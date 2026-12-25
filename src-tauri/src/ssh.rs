//! The built-in `ssh` tool: runs one command on a host the user listed, through the system `ssh`
//! program. The model only names a host by its number and gives a command. The app itself logs in
//! with what the user saved for that host (the user's SSH setup, a key file or a password kept in
//! the system keychain); no credential, user name or address ever goes to or comes from the model.
//! The host key must already be known (strict checking).

use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use crate::provider::ToolDefinition;
use crate::secrets::SecretStore;
use crate::tools::Tool;

const COMMAND_TIMEOUT: Duration = Duration::from_secs(30);
const CONNECT_TIMEOUT_SECONDS: &str = "10";
const OUTPUT_LIMIT: usize = 20_000;
const SECRET_VARIABLE: &str = "MYGPT_SSH_SECRET";

fn default_auth() -> String {
    "agent".to_owned()
}

/// A host the user allows the tool to reach.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SshHost {
    /// The number the chat uses ("#2"). `0` while the host is new; set when it is saved, never reused.
    #[serde(default)]
    pub id: u32,
    pub name: String,
    /// Only for sorting the list in Settings.
    #[serde(default)]
    pub group: String,
    pub host: String,
    pub user: String,
    pub port: u16,
    /// `agent` (the user's SSH setup), `key` (a key file) or `password`.
    #[serde(default = "default_auth")]
    pub auth: String,
    #[serde(default)]
    pub key_path: String,
    pub enabled: bool,
}

impl SshHost {
    /// Why the entry cannot be saved, or `None` when it is fine.
    pub fn problem(&self) -> Option<String> {
        let plain = |text: &str| {
            !text.is_empty() && !text.starts_with('-') && !text.contains(char::is_whitespace)
        };
        if self.name.trim().is_empty() {
            Some("The name is empty.".to_owned())
        } else if !plain(&self.host) {
            Some("The host is empty or has spaces or a leading dash.".to_owned())
        } else if !plain(&self.user) {
            Some("The user is empty or has spaces or a leading dash.".to_owned())
        } else if self.port == 0 {
            Some("The port must be between 1 and 65535.".to_owned())
        } else if !["agent", "key", "password"].contains(&self.auth.as_str()) {
            Some("The login must be the SSH setup, a key file or a password.".to_owned())
        } else if self.auth == "key" && !plain(&self.key_path) {
            Some("The key file path is empty or has spaces or a leading dash.".to_owned())
        } else {
            None
        }
    }
}

#[derive(Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
struct HostFile {
    next_id: u32,
    #[serde(default)]
    groups: Vec<String>,
    hosts: Vec<SshHost>,
}

/// The saved hosts, kept in a JSON file in the app data folder; their secrets are in the keychain.
pub struct HostStore {
    path: Option<PathBuf>,
    askpass: PathBuf,
    secrets: Arc<dyn SecretStore>,
    state: Mutex<HostFile>,
}

/// The arguments and the environment of one `ssh` process.
type Login = (Vec<String>, Vec<(String, String)>);

fn secret_account(id: u32) -> String {
    format!("ssh-host-{id}")
}

impl HostStore {
    pub fn open(path: PathBuf, secrets: Arc<dyn SecretStore>) -> Self {
        let mut file: HostFile = std::fs::read_to_string(&path)
            .ok()
            .and_then(|text| serde_json::from_str(&text).ok())
            .unwrap_or_default();
        let highest = file.hosts.iter().map(|host| host.id).max().unwrap_or(0);
        file.next_id = file.next_id.max(highest + 1).max(1);
        // a group that only the hosts knew (saved before groups were a list) joins the list
        for group in file.hosts.iter().map(|host| host.group.clone()) {
            if !group.is_empty() && !file.groups.contains(&group) {
                file.groups.push(group);
            }
        }
        let askpass = path.with_file_name(askpass_file_name());
        Self {
            path: Some(path),
            askpass,
            secrets,
            state: Mutex::new(file),
        }
    }

    #[cfg(test)]
    pub fn in_memory(hosts: Vec<SshHost>, secrets: Arc<dyn SecretStore>) -> Self {
        let next_id = hosts.iter().map(|host| host.id).max().unwrap_or(0) + 1;
        Self {
            path: None,
            askpass: std::env::temp_dir().join(format!("askpass-{}.sh", uuid::Uuid::new_v4())),
            secrets,
            state: Mutex::new(HostFile {
                next_id,
                groups: Vec::new(),
                hosts,
            }),
        }
    }

    pub fn list(&self) -> Vec<SshHost> {
        self.state
            .lock()
            .map(|state| state.hosts.clone())
            .unwrap_or_default()
    }

    pub fn groups(&self) -> Vec<String> {
        self.state
            .lock()
            .map(|state| state.groups.clone())
            .unwrap_or_default()
    }

    fn write(&self, file: &HostFile) -> Result<(), String> {
        if let Some(path) = &self.path {
            let text = serde_json::to_string_pretty(file).map_err(|error| error.to_string())?;
            std::fs::write(path, text).map_err(|error| error.to_string())?;
        }
        Ok(())
    }

    /// Adds a group to the list; an empty or known name is refused.
    pub fn add_group(&self, name: &str) -> Result<Vec<String>, String> {
        let name = name.trim();
        let mut state = self
            .state
            .lock()
            .map_err(|_| "the host list is unavailable".to_owned())?;
        if name.is_empty() {
            return Err("The group name is empty.".to_owned());
        }
        if state.groups.iter().any(|group| group == name) {
            return Err(format!("There is already a group named \"{name}\"."));
        }
        state.groups.push(name.to_owned());
        self.write(&state)?;
        Ok(state.groups.clone())
    }

    /// Removes a group from the list, but only when no host is in it.
    pub fn delete_group(&self, name: &str) -> Result<Vec<String>, String> {
        let mut state = self
            .state
            .lock()
            .map_err(|_| "the host list is unavailable".to_owned())?;
        let users = state.hosts.iter().filter(|host| host.group == name).count();
        if users > 0 {
            return Err(format!(
                "The group \"{name}\" still has {users} host(s). Move or delete them first."
            ));
        }
        state.groups.retain(|group| group != name);
        self.write(&state)?;
        Ok(state.groups.clone())
    }

    /// The numbers of the hosts that have a saved secret.
    pub fn hosts_with_secret(&self) -> Vec<u32> {
        self.list()
            .into_iter()
            .filter(|host| self.has_secret(host.id))
            .map(|host| host.id)
            .collect()
    }

    fn has_secret(&self, id: u32) -> bool {
        matches!(self.secrets.get(&secret_account(id)), Ok(Some(_)))
    }

    /// Saves a password or a key passphrase for a saved host, in the keychain only.
    pub fn set_secret(&self, id: u32, secret: &str) -> Result<(), String> {
        if !self.list().iter().any(|host| host.id == id) {
            return Err("That host is not saved.".to_owned());
        }
        self.secrets.set(&secret_account(id), secret)
    }

    pub fn clear_secret(&self, id: u32) -> Result<(), String> {
        self.secrets.delete(&secret_account(id))
    }

    /// Replaces the whole list after checking every entry. New hosts (number 0) get the next free
    /// number, a number that is not in the list is refused, and the secret of a deleted host is
    /// removed from the keychain. Returns the list as saved.
    pub fn save(&self, hosts: Vec<SshHost>) -> Result<Vec<SshHost>, String> {
        let mut state = self
            .state
            .lock()
            .map_err(|_| "the host list is unavailable".to_owned())?;
        let mut hosts = hosts;
        for index in 0..hosts.len() {
            if let Some(problem) = hosts[index].problem() {
                return Err(format!("{}: {problem}", hosts[index].name));
            }
            if hosts[..index]
                .iter()
                .any(|earlier| earlier.name == hosts[index].name)
            {
                return Err(format!(
                    "There are two hosts named \"{}\".",
                    hosts[index].name
                ));
            }
        }
        if let Some(host) = hosts
            .iter()
            .find(|host| !host.group.is_empty() && !state.groups.contains(&host.group))
        {
            return Err(format!(
                "{}: the group \"{}\" is not in the list.",
                host.name, host.group
            ));
        }
        let mut next_id = state.next_id;
        for host in &mut hosts {
            if host.id == 0 {
                host.id = next_id;
                next_id += 1;
            } else if !state.hosts.iter().any(|known| known.id == host.id) {
                return Err(format!("Host #{} does not exist.", host.id));
            }
        }
        let file = HostFile {
            next_id,
            groups: state.groups.clone(),
            hosts: hosts.clone(),
        };
        if let Some(path) = &self.path {
            let text = serde_json::to_string_pretty(&file).map_err(|error| error.to_string())?;
            std::fs::write(path, text).map_err(|error| error.to_string())?;
        }
        let removed: Vec<u32> = state
            .hosts
            .iter()
            .map(|host| host.id)
            .filter(|id| !hosts.iter().any(|host| host.id == *id))
            .collect();
        *state = file;
        drop(state);
        for id in removed {
            let _ = self.secrets.delete(&secret_account(id));
        }
        Ok(hosts)
    }

    fn find_enabled(&self, id: u32) -> Option<SshHost> {
        self.list()
            .into_iter()
            .find(|host| host.enabled && host.id == id)
    }

    fn find(&self, id: u32) -> Option<SshHost> {
        self.list().into_iter().find(|host| host.id == id)
    }

    /// The program arguments and the environment to log in to a host with what the user saved.
    /// The secret only ever goes into the environment of the one `ssh` process, read by a helper
    /// program, so no prompt can appear and the secret is never in the arguments.
    fn login(&self, host: &SshHost, command: &str) -> Result<Login, String> {
        let secret = self.secrets.get(&secret_account(host.id))?;
        let mut options = vec![
            "StrictHostKeyChecking=yes".to_owned(),
            format!("ConnectTimeout={CONNECT_TIMEOUT_SECONDS}"),
        ];
        let mut arguments = Vec::new();
        let mut environment = Vec::new();
        let ask_with = |secret: String, environment: &mut Vec<(String, String)>, path: &Path| {
            environment.push(("SSH_ASKPASS".to_owned(), path.display().to_string()));
            environment.push(("SSH_ASKPASS_REQUIRE".to_owned(), "force".to_owned()));
            environment.push((SECRET_VARIABLE.to_owned(), secret));
        };
        match (host.auth.as_str(), secret) {
            ("password", None) => {
                return Err("No password is saved for this host.".to_owned());
            }
            ("password", Some(secret)) => {
                options.extend([
                    "PreferredAuthentications=password,keyboard-interactive".to_owned(),
                    "PubkeyAuthentication=no".to_owned(),
                    "NumberOfPasswordPrompts=1".to_owned(),
                ]);
                write_askpass(&self.askpass)?;
                ask_with(secret, &mut environment, &self.askpass);
            }
            ("key", secret) => {
                arguments.extend(["-i".to_owned(), host.key_path.clone()]);
                options.extend([
                    "IdentitiesOnly=yes".to_owned(),
                    "PasswordAuthentication=no".to_owned(),
                    "KbdInteractiveAuthentication=no".to_owned(),
                ]);
                match secret {
                    Some(passphrase) => {
                        write_askpass(&self.askpass)?;
                        ask_with(passphrase, &mut environment, &self.askpass);
                    }
                    None => options.push("BatchMode=yes".to_owned()),
                }
            }
            _ => options.extend([
                "BatchMode=yes".to_owned(),
                "PasswordAuthentication=no".to_owned(),
                "KbdInteractiveAuthentication=no".to_owned(),
            ]),
        }
        for option in options {
            arguments.extend(["-o".to_owned(), option]);
        }
        arguments.extend([
            "-p".to_owned(),
            host.port.to_string(),
            "-l".to_owned(),
            host.user.clone(),
            host.host.clone(),
            "--".to_owned(),
            command.to_owned(),
        ]);
        Ok((arguments, environment))
    }
}

/// Writes the small helper that `ssh` calls for a secret: it prints the one in its environment.
fn write_askpass(path: &Path) -> Result<(), String> {
    let script = askpass_script(cfg!(windows));
    if std::fs::read_to_string(path).ok().as_deref() != Some(script.as_str()) {
        std::fs::write(path, script).map_err(|error| error.to_string())?;
    }
    make_executable(path)
}

/// The file name of the helper: Windows runs `.cmd` files, other systems an executable script.
fn askpass_file_name() -> &'static str {
    if cfg!(windows) {
        "ssh-askpass.cmd"
    } else {
        "ssh-askpass.sh"
    }
}

/// The helper script. The secret is only read from the environment of the ssh process, so it is on
/// no command line. On Windows PowerShell reads it, because `cmd` would act on `&` or `%` in it.
fn askpass_script(windows: bool) -> String {
    if windows {
        format!(
            "@echo off\r\npowershell -NoProfile -NonInteractive -Command \"[Console]::Out.WriteLine($env:{SECRET_VARIABLE})\"\r\n"
        )
    } else {
        format!("#!/bin/sh\nprintf '%s\\n' \"${SECRET_VARIABLE}\"\n")
    }
}

#[cfg(unix)]
fn make_executable(path: &Path) -> Result<(), String> {
    use std::os::unix::fs::PermissionsExt;
    std::fs::set_permissions(path, std::fs::Permissions::from_mode(0o700))
        .map_err(|error| error.to_string())
}

#[cfg(not(unix))]
fn make_executable(_path: &Path) -> Result<(), String> {
    Ok(())
}

/// What a finished process left behind.
#[derive(Debug, PartialEq, Eq)]
pub struct ProcessOutput {
    pub status: Option<i32>,
    pub text: String,
    pub cut: bool,
}

/// Runs the process; tests replace it so no real connection is made.
pub trait Runner: Send + Sync {
    fn run(
        &self,
        arguments: &[String],
        environment: &[(String, String)],
    ) -> Result<ProcessOutput, String>;
}

/// Starts the system `ssh`.
pub struct SystemSsh;

impl Runner for SystemSsh {
    fn run(
        &self,
        arguments: &[String],
        environment: &[(String, String)],
    ) -> Result<ProcessOutput, String> {
        run_process("ssh", arguments, environment, COMMAND_TIMEOUT, OUTPUT_LIMIT)
    }
}

/// Runs a program with no input, a time limit and an output limit (stdout and stderr together).
pub fn run_process(
    program: &str,
    arguments: &[String],
    environment: &[(String, String)],
    timeout: Duration,
    limit: usize,
) -> Result<ProcessOutput, String> {
    let mut child = Command::new(program)
        .args(arguments)
        .envs(environment.iter().map(|(key, value)| (key, value)))
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|error| format!("Could not start {program}: {error}"))?;
    let read = |stream: Option<Box<dyn Read + Send>>| {
        std::thread::spawn(move || {
            let mut bytes = Vec::new();
            if let Some(mut stream) = stream {
                let _ = stream
                    .by_ref()
                    .take(limit as u64 + 1)
                    .read_to_end(&mut bytes);
            }
            bytes
        })
    };
    let out = read(
        child
            .stdout
            .take()
            .map(|s| Box::new(s) as Box<dyn Read + Send>),
    );
    let err = read(
        child
            .stderr
            .take()
            .map(|s| Box::new(s) as Box<dyn Read + Send>),
    );

    let started = Instant::now();
    let status = loop {
        match child.try_wait().map_err(|error| error.to_string())? {
            Some(status) => break status.code(),
            None if started.elapsed() >= timeout => {
                let _ = child.kill();
                let _ = child.wait();
                return Err(format!(
                    "The command did not finish within {} seconds and was stopped.",
                    timeout.as_secs()
                ));
            }
            None => std::thread::sleep(Duration::from_millis(20)),
        }
    };
    let mut bytes = out.join().unwrap_or_default();
    bytes.extend(err.join().unwrap_or_default());
    let cut = bytes.len() > limit;
    bytes.truncate(limit);
    Ok(ProcessOutput {
        status,
        text: String::from_utf8_lossy(&bytes).into_owned(),
        cut,
    })
}

/// A failure of `ssh` itself (status 255) in plain words.
fn describe_ssh_failure(text: &str) -> String {
    let lower = text.to_lowercase();
    if lower.contains("host key verification failed")
        || lower.contains("remote host identification has changed")
    {
        "The host key is unknown or has changed, so the command was not run. Check the host in Settings before trying again.".to_owned()
    } else if lower.contains("permission denied") {
        "The login was refused. Check the login method and the saved password or key in Settings."
            .to_owned()
    } else if lower.contains("timed out") {
        "The connection timed out.".to_owned()
    } else {
        format!("The connection failed: {}", text.trim())
    }
}

/// The result of "Test" on a host, in plain words.
#[derive(Debug, PartialEq, Eq, Serialize)]
#[serde(tag = "status", rename_all = "snake_case")]
pub enum HostTest {
    Ok {
        message: String,
    },
    /// The key is not in the user's known hosts; the user may choose to trust it.
    UnknownKey {
        message: String,
    },
    KeyChanged {
        message: String,
    },
    Failed {
        message: String,
    },
}

impl HostStore {
    /// Connects to a saved host and runs the harmless `true`; no command of the user or the model runs.
    pub fn test(&self, runner: &dyn Runner, id: u32) -> HostTest {
        let failed = |message: String| HostTest::Failed { message };
        let Some(host) = self.find(id) else {
            return failed("Save the host first.".to_owned());
        };
        let (arguments, environment) = match self.login(&host, "true") {
            Ok(login) => login,
            Err(message) => return failed(message),
        };
        match runner.run(&arguments, &environment) {
            Err(message) => failed(message),
            Ok(output) if output.status == Some(0) => HostTest::Ok {
                message: "It works: the host answered and the login was accepted.".to_owned(),
            },
            Ok(output) if output.status == Some(255) => {
                let lower = output.text.to_lowercase();
                if lower.contains("identification has changed") {
                    HostTest::KeyChanged { message: "The host key has changed since you trusted it. This can mean the host was rebuilt or that someone is in the way. Nothing was run.".to_owned() }
                } else if lower.contains("host key verification failed") {
                    HostTest::UnknownKey { message: "The host key is not known yet. You can trust it after checking the fingerprint with the host's owner.".to_owned() }
                } else {
                    failed(describe_ssh_failure(&output.text))
                }
            }
            Ok(output) => failed(format!("The check ended with status {:?}.", output.status)),
        }
    }

    /// Adds the host's current key to the user's known hosts. Called only after the user confirmed
    /// that exact host in the app; the tool itself never accepts a key.
    pub fn accept_host_key(&self, id: u32) -> Result<(), String> {
        use std::io::Write;
        let host = self.find(id).ok_or("That host is not in the list.")?;
        let arguments = [
            "-T".to_owned(),
            "5".to_owned(),
            "-p".to_owned(),
            host.port.to_string(),
            host.host.clone(),
        ];
        let scan = run_process(
            "ssh-keyscan",
            &arguments,
            &[],
            Duration::from_secs(10),
            OUTPUT_LIMIT,
        )?;
        let lines = key_lines(&scan.text);
        if lines.is_empty() {
            return Err("The host did not answer with a key.".to_owned());
        }
        let home = std::env::var_os("HOME").ok_or("There is no home folder.")?;
        let directory = PathBuf::from(home).join(".ssh");
        std::fs::create_dir_all(&directory).map_err(|error| error.to_string())?;
        let mut file = std::fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(directory.join("known_hosts"))
            .map_err(|error| error.to_string())?;
        for line in lines {
            writeln!(file, "{line}").map_err(|error| error.to_string())?;
        }
        Ok(())
    }
}

/// The key lines of an `ssh-keyscan` answer (comment lines dropped).
fn key_lines(scan: &str) -> Vec<&str> {
    scan.lines()
        .filter(|line| !line.trim().is_empty() && !line.starts_with('#'))
        .collect()
}

/// The `ssh` tool.
pub struct SshTool {
    hosts: Arc<HostStore>,
    runner: Box<dyn Runner>,
}

impl SshTool {
    pub fn new(hosts: Arc<HostStore>, runner: Box<dyn Runner>) -> Self {
        Self { hosts, runner }
    }
}

/// `2`, `"2"` and `"#2"` all mean host number 2.
fn host_number(value: &Value) -> Option<u32> {
    match value {
        Value::Number(number) => number.as_u64().and_then(|n| u32::try_from(n).ok()),
        Value::String(text) => text.trim().trim_start_matches('#').parse().ok(),
        _ => None,
    }
}

impl Tool for SshTool {
    fn definition(&self) -> ToolDefinition {
        // names only: no address, user or secret is ever shown to the model
        let listed: Vec<String> = self
            .hosts
            .list()
            .into_iter()
            .filter(|host| host.enabled)
            .map(|host| format!("#{} {}", host.id, host.name))
            .collect();
        ToolDefinition {
            name: "ssh".to_owned(),
            description: format!(
                "Run one shell command on a host the user has listed, over SSH. Give the host by its number. Available hosts: {}.",
                if listed.is_empty() {
                    "none".to_owned()
                } else {
                    listed.join(", ")
                }
            ),
            parameters: json!({
                "type": "object",
                "properties": {
                    "host": { "type": "string", "description": "The number of a listed host, such as #2" },
                    "command": { "type": "string", "description": "The command to run" },
                },
                "required": ["host", "command"],
            }),
        }
    }

    fn run(&self, arguments: &Value) -> Result<String, String> {
        let command = arguments["command"].as_str().unwrap_or_default();
        if command.trim().is_empty() {
            return Err("There is no command to run.".to_owned());
        }
        let host = host_number(&arguments["host"])
            .and_then(|id| self.hosts.find_enabled(id))
            .ok_or_else(|| {
                "That host number is not in the list of allowed hosts, so nothing was run."
                    .to_owned()
            })?;

        let (login, environment) = self.hosts.login(&host, command)?;
        let output = self.runner.run(&login, &environment)?;
        if output.status == Some(255) {
            return Err(describe_ssh_failure(&output.text));
        }
        let mut text = output.text;
        if output.cut {
            text.push_str("\n[output cut at the size limit]");
        }
        match output.status {
            Some(0) => Ok(text),
            Some(code) => Ok(format!("{text}\n[exit status {code}]")),
            None => Err("The command ended without an exit status.".to_owned()),
        }
    }
}

#[cfg(test)]
#[allow(non_snake_case)]
mod tests {
    use std::sync::Mutex as StdMutex;

    use super::*;
    use crate::secrets::MemorySecrets;

    fn host(id: u32, name: &str, enabled: bool) -> SshHost {
        SshHost {
            id,
            name: name.to_owned(),
            group: String::new(),
            host: format!("{name}.example"),
            user: "ops".to_owned(),
            port: 22,
            auth: "agent".to_owned(),
            key_path: String::new(),
            enabled,
        }
    }

    type Calls = Arc<StdMutex<Vec<(Vec<String>, Vec<(String, String)>)>>>;

    struct Fake {
        calls: Calls,
        reply: ProcessOutput,
    }

    impl Runner for Fake {
        fn run(
            &self,
            arguments: &[String],
            environment: &[(String, String)],
        ) -> Result<ProcessOutput, String> {
            self.calls
                .lock()
                .unwrap()
                .push((arguments.to_vec(), environment.to_vec()));
            Ok(ProcessOutput {
                status: self.reply.status,
                text: self.reply.text.clone(),
                cut: self.reply.cut,
            })
        }
    }

    fn fake(status: i32, text: &str, cut: bool) -> (Fake, Calls) {
        let calls: Calls = Arc::default();
        let runner = Fake {
            calls: Arc::clone(&calls),
            reply: ProcessOutput {
                status: Some(status),
                text: text.to_owned(),
                cut,
            },
        };
        (runner, calls)
    }

    fn store(hosts: Vec<SshHost>) -> Arc<HostStore> {
        Arc::new(HostStore::in_memory(
            hosts,
            Arc::new(MemorySecrets::default()),
        ))
    }

    fn tool(hosts: Vec<SshHost>, status: i32, text: &str, cut: bool) -> (SshTool, Calls) {
        let (runner, calls) = fake(status, text, cut);
        (SshTool::new(store(hosts), Box::new(runner)), calls)
    }

    #[test]
    fn E06_C9_a_host_that_is_not_listed_or_is_off_is_refused_without_a_connection() {
        let (tool, calls) = tool(
            vec![host(1, "db1", true), host(2, "off", false)],
            0,
            "x",
            false,
        );
        for number in ["#9", "#2", "db1", "db1.example"] {
            let error = tool
                .run(&json!({ "host": number, "command": "uptime" }))
                .unwrap_err();
            assert!(
                error.contains("not in the list of allowed hosts"),
                "{number}"
            );
        }
        assert!(calls.lock().unwrap().is_empty());
    }

    #[test]
    fn E06_C25_the_tool_does_nothing_for_a_host_that_is_switched_off() {
        let (tool, calls) = tool(vec![host(1, "off", false)], 0, "x", false);
        assert!(
            tool.run(&json!({ "host": "#1", "command": "uptime" }))
                .is_err()
        );
        assert!(calls.lock().unwrap().is_empty());
    }

    #[test]
    fn E06_C10_E06_C33_the_command_runs_on_the_host_with_that_number() {
        let (tool, calls) = tool(
            vec![host(1, "a", true), host(7, "db1", true)],
            0,
            "up",
            false,
        );
        for number in [json!("#7"), json!("7"), json!(7)] {
            assert_eq!(
                tool.run(&json!({ "host": number, "command": "uptime -p" })),
                Ok("up".to_owned())
            );
        }
        let calls = calls.lock().unwrap();
        assert_eq!(calls.len(), 3);
        let arguments = &calls[0].0;
        assert_eq!(
            &arguments[arguments.len() - 3..],
            ["db1.example", "--", "uptime -p"]
        );
        assert!(
            arguments
                .windows(2)
                .any(|pair| pair == ["-o", "BatchMode=yes"])
        );
    }

    #[test]
    fn E06_C33_E06_C34_the_model_is_told_numbers_and_names_but_no_address_user_or_secret() {
        let mut secret_host = host(3, "db1", true);
        secret_host.auth = "password".to_owned();
        let (tool, _) = tool(vec![secret_host, host(4, "off", false)], 0, "", false);
        let definition = tool.definition();
        assert!(definition.description.contains("#3 db1"));
        assert!(!definition.description.contains("off"));
        let text = serde_json::to_string(&definition).unwrap();
        for hidden in ["db1.example", "ops", "22", "password"] {
            assert!(!text.contains(hidden), "{hidden} reached the model");
        }
        let properties = definition.parameters["properties"].as_object().unwrap();
        assert_eq!(
            properties.keys().map(String::as_str).collect::<Vec<_>>(),
            ["command", "host"]
        );
    }

    #[test]
    fn E06_C32_numbers_are_given_when_saved_and_never_reused() {
        let hosts = store(Vec::new());
        let saved = hosts
            .save(vec![host(0, "a", true), host(0, "b", true)])
            .unwrap();
        assert_eq!(saved.iter().map(|h| h.id).collect::<Vec<_>>(), vec![1, 2]);
        // delete the last one: its number is not given to the next host
        hosts.save(vec![saved[0].clone()]).unwrap();
        let again = hosts
            .save(vec![saved[0].clone(), host(0, "c", true)])
            .unwrap();
        assert_eq!(again[1].id, 3);
        assert!(
            hosts
                .save(vec![host(99, "x", true)])
                .unwrap_err()
                .contains("does not exist")
        );
    }

    #[test]
    fn E06_C32_the_next_number_survives_a_restart() {
        let path = std::env::temp_dir().join(format!("hosts-{}.json", uuid::Uuid::new_v4()));
        let secrets: Arc<dyn SecretStore> = Arc::new(MemorySecrets::default());
        let first = HostStore::open(path.clone(), Arc::clone(&secrets));
        let saved = first
            .save(vec![host(0, "a", true), host(0, "b", true)])
            .unwrap();
        first.save(vec![saved[0].clone()]).unwrap();
        let reopened = HostStore::open(path.clone(), secrets);
        assert_eq!(reopened.list().len(), 1);
        assert_eq!(
            reopened
                .save(vec![saved[0].clone(), host(0, "c", true)])
                .unwrap()[1]
                .id,
            3
        );
        let _ = std::fs::remove_file(path);
    }

    #[test]
    fn E06_C13_E06_C36_a_password_is_only_in_the_keychain_and_the_environment_of_the_ssh_process() {
        let path = std::env::temp_dir().join(format!("hosts-{}.json", uuid::Uuid::new_v4()));
        let hosts = HostStore::open(path.clone(), Arc::new(MemorySecrets::default()));
        let mut entry = host(0, "db1", true);
        entry.auth = "password".to_owned();
        let saved = hosts.save(vec![entry]).unwrap();
        hosts.set_secret(saved[0].id, "hunter2-secret").unwrap();

        assert_eq!(hosts.hosts_with_secret(), vec![1]);
        let file = std::fs::read_to_string(&path).unwrap();
        assert!(!file.contains("hunter2-secret"));
        let (arguments, environment) = hosts.login(&saved[0], "uptime").unwrap();
        assert!(
            arguments
                .iter()
                .all(|argument| !argument.contains("hunter2-secret"))
        );
        assert!(environment.contains(&(SECRET_VARIABLE.to_owned(), "hunter2-secret".to_owned())));
        let _ = std::fs::remove_file(path);
    }

    #[test]
    fn E06_C13_E06_C37_a_password_login_never_prompts_and_a_missing_password_is_an_error() {
        let secrets = Arc::new(MemorySecrets::default());
        let hosts = Arc::new(HostStore::in_memory(Vec::new(), secrets));
        let mut entry = host(0, "db1", true);
        entry.auth = "password".to_owned();
        let saved = hosts.save(vec![entry]).unwrap();
        let (runner, calls) = fake(0, "ok", false);
        let tool = SshTool::new(Arc::clone(&hosts), Box::new(runner));

        let error = tool
            .run(&json!({ "host": "#1", "command": "id" }))
            .unwrap_err();
        assert!(error.contains("No password is saved"));
        assert!(calls.lock().unwrap().is_empty());

        hosts.set_secret(saved[0].id, "pw").unwrap();
        tool.run(&json!({ "host": "#1", "command": "id" })).unwrap();
        let (arguments, environment) = calls.lock().unwrap()[0].clone();
        assert!(
            environment
                .iter()
                .any(|(key, value)| key == "SSH_ASKPASS_REQUIRE" && value == "force")
        );
        assert!(
            arguments
                .windows(2)
                .any(|pair| pair == ["-o", "PubkeyAuthentication=no"])
        );
        assert!(
            !arguments
                .windows(2)
                .any(|pair| pair == ["-o", "BatchMode=yes"])
        );
    }

    #[test]
    fn E06_C35_a_key_file_is_passed_and_only_that_key_is_tried() {
        let hosts = store(Vec::new());
        let mut entry = host(0, "db1", true);
        entry.auth = "key".to_owned();
        entry.key_path = "/Users/me/.ssh/id_work".to_owned();
        let saved = hosts.save(vec![entry]).unwrap();
        let (arguments, environment) = hosts.login(&saved[0], "id").unwrap();
        assert!(
            arguments
                .windows(2)
                .any(|pair| pair == ["-i", "/Users/me/.ssh/id_work"])
        );
        assert!(
            arguments
                .windows(2)
                .any(|pair| pair == ["-o", "IdentitiesOnly=yes"])
        );
        assert!(
            arguments
                .windows(2)
                .any(|pair| pair == ["-o", "BatchMode=yes"])
        );
        assert!(environment.is_empty());
    }

    #[test]
    fn E06_C36_a_key_passphrase_goes_through_the_helper_not_the_arguments() {
        let hosts = store(Vec::new());
        let mut entry = host(0, "db1", true);
        entry.auth = "key".to_owned();
        entry.key_path = "/k".to_owned();
        let saved = hosts.save(vec![entry]).unwrap();
        hosts.set_secret(saved[0].id, "phrase").unwrap();
        let (arguments, environment) = hosts.login(&saved[0], "id").unwrap();
        assert!(!arguments.iter().any(|argument| argument.contains("phrase")));
        assert!(environment.contains(&(SECRET_VARIABLE.to_owned(), "phrase".to_owned())));
        assert!(
            !arguments
                .windows(2)
                .any(|pair| pair == ["-o", "BatchMode=yes"])
        );
    }

    #[test]
    fn E06_C37_the_helper_prints_the_secret_of_its_environment() {
        let path = std::env::temp_dir().join(format!("askpass-{}.sh", uuid::Uuid::new_v4()));
        write_askpass(&path).unwrap();
        let output = run_process(
            path.to_str().unwrap(),
            &[],
            &[(SECRET_VARIABLE.to_owned(), "s3cret".to_owned())],
            Duration::from_secs(5),
            100,
        )
        .unwrap();
        assert_eq!(output.text, "s3cret\n");
        let _ = std::fs::remove_file(path);
    }

    #[test]
    fn E06_C38_deleting_a_host_deletes_its_secret() {
        let hosts = store(Vec::new());
        let saved = hosts.save(vec![host(0, "a", true)]).unwrap();
        hosts.set_secret(saved[0].id, "pw").unwrap();
        assert_eq!(hosts.hosts_with_secret(), vec![1]);
        hosts.save(Vec::new()).unwrap();
        assert!(hosts.secrets.get(&secret_account(1)).unwrap().is_none());
    }

    #[test]
    fn E06_C11_an_unknown_or_changed_host_key_stops_the_command_with_the_reason() {
        let (tool, _) = tool(
            vec![host(1, "db1", true)],
            255,
            "Host key verification failed.",
            false,
        );
        let error = tool
            .run(&json!({ "host": "#1", "command": "uptime" }))
            .unwrap_err();
        assert!(error.contains("host key is unknown or has changed"));
    }

    #[test]
    fn E06_C37_a_refused_login_is_reported() {
        let (tool, _) = tool(
            vec![host(1, "db1", true)],
            255,
            "ops@db1: Permission denied (publickey).",
            false,
        );
        let error = tool
            .run(&json!({ "host": "#1", "command": "uptime" }))
            .unwrap_err();
        assert!(error.contains("login was refused"));
    }

    #[test]
    fn E06_C12_cut_output_says_so_and_a_failing_command_shows_its_status() {
        let (cut, _) = tool(vec![host(1, "db1", true)], 0, "lots", true);
        let text = cut
            .run(&json!({ "host": "#1", "command": "dmesg" }))
            .unwrap();
        assert!(text.contains("[output cut at the size limit]"));
        let (failing, _) = tool(vec![host(1, "db1", true)], 2, "nope", false);
        let text = failing
            .run(&json!({ "host": "#1", "command": "false" }))
            .unwrap();
        assert!(text.contains("[exit status 2]"));
    }

    #[test]
    fn E06_C12_a_command_that_runs_too_long_is_stopped() {
        let error = run_process(
            "sleep",
            &["5".to_owned()],
            &[],
            Duration::from_millis(200),
            100,
        )
        .unwrap_err();
        assert!(error.contains("was stopped"));
    }

    #[test]
    fn E06_C12_output_beyond_the_limit_is_cut() {
        let arguments = ["-c".to_owned(), "yes x | head -c 5000".to_owned()];
        let output = run_process("sh", &arguments, &[], Duration::from_secs(5), 100).unwrap();
        assert_eq!(output.text.len(), 100);
        assert!(output.cut);
    }

    #[test]
    fn E06_C26_the_test_of_a_host_explains_each_outcome_in_plain_words() {
        let answer = |status: i32, text: &str| {
            let hosts = store(vec![host(1, "db1", true)]);
            let (runner, _) = fake(status, text, false);
            hosts.test(&runner, 1)
        };
        assert!(matches!(answer(0, ""), HostTest::Ok { .. }));
        assert!(matches!(
            answer(255, "Host key verification failed."),
            HostTest::UnknownKey { .. }
        ));
        assert!(matches!(
            answer(
                255,
                "WARNING: REMOTE HOST IDENTIFICATION HAS CHANGED!\nHost key verification failed."
            ),
            HostTest::KeyChanged { .. }
        ));
        assert!(
            matches!(answer(255, "Permission denied (publickey)."), HostTest::Failed { message } if message.contains("refused"))
        );
        assert!(
            matches!(answer(255, "Connection timed out"), HostTest::Failed { message } if message.contains("timed out"))
        );
    }

    #[test]
    fn E06_C26_the_test_runs_only_the_harmless_check() {
        let hosts = store(vec![host(1, "db1", true)]);
        let (runner, calls) = fake(0, "", false);
        hosts.test(&runner, 1);
        assert_eq!(calls.lock().unwrap()[0].0.last().unwrap(), "true");
    }

    #[test]
    fn E06_C11_only_key_lines_of_a_scan_are_kept() {
        let scan = "# db1.example:22 SSH-2.0\ndb1.example ssh-ed25519 AAAA\n\n";
        assert_eq!(key_lines(scan), vec!["db1.example ssh-ed25519 AAAA"]);
    }

    #[test]
    fn E06_C24_E06_C35_entries_are_checked() {
        let hosts = store(Vec::new());
        assert!(
            hosts
                .save(vec![host(0, "a", true), host(0, "a", true)])
                .unwrap_err()
                .contains("two hosts")
        );
        let mut bad = host(0, "b", true);
        bad.host = "-oProxyCommand=x".to_owned();
        assert!(hosts.save(vec![bad]).is_err());
        let mut no_key = host(0, "c", true);
        no_key.auth = "key".to_owned();
        assert!(hosts.save(vec![no_key]).unwrap_err().contains("key file"));
        let mut odd = host(0, "d", true);
        odd.auth = "telepathy".to_owned();
        assert!(hosts.save(vec![odd]).is_err());
    }

    #[test]
    fn E06_C39_the_group_is_kept_and_changes_nothing_else() {
        let hosts = store(Vec::new());
        hosts.add_group("Production").unwrap();
        let mut entry = host(0, "a", true);
        entry.group = "Production".to_owned();
        let saved = hosts.save(vec![entry]).unwrap();
        assert_eq!(hosts.list()[0].group, "Production");
        assert_eq!(saved[0].id, 1);
    }

    #[test]
    fn E06_C42_E06_C45_groups_are_added_once_and_need_a_name() {
        let hosts = store(Vec::new());
        assert_eq!(
            hosts.add_group(" Production ").unwrap(),
            vec!["Production".to_owned()]
        );
        assert!(
            hosts
                .add_group("Production")
                .unwrap_err()
                .contains("already a group")
        );
        assert!(hosts.add_group("  ").unwrap_err().contains("empty"));
    }

    #[test]
    fn E06_C43_a_host_can_only_use_a_group_from_the_list() {
        let hosts = store(Vec::new());
        let mut entry = host(0, "a", true);
        entry.group = "Nope".to_owned();
        assert!(
            hosts
                .save(vec![entry.clone()])
                .unwrap_err()
                .contains("not in the list")
        );
        hosts.add_group("Nope").unwrap();
        hosts.save(vec![entry]).unwrap();
    }

    #[test]
    fn E06_C44_a_group_with_hosts_cannot_be_deleted() {
        let hosts = store(Vec::new());
        hosts.add_group("Production").unwrap();
        let mut entry = host(0, "a", true);
        entry.group = "Production".to_owned();
        let saved = hosts.save(vec![entry]).unwrap();
        assert!(
            hosts
                .delete_group("Production")
                .unwrap_err()
                .contains("still has 1")
        );
        let mut moved = saved[0].clone();
        moved.group = String::new();
        hosts.save(vec![moved]).unwrap();
        assert!(hosts.delete_group("Production").unwrap().is_empty());
    }

    #[test]
    fn E06_C46_groups_survive_a_restart_and_old_host_groups_join_the_list() {
        let path = std::env::temp_dir().join(format!("hosts-{}.json", uuid::Uuid::new_v4()));
        let secrets: Arc<dyn SecretStore> = Arc::new(MemorySecrets::default());
        let first = HostStore::open(path.clone(), Arc::clone(&secrets));
        first.add_group("Staging").unwrap();
        assert_eq!(
            HostStore::open(path.clone(), Arc::clone(&secrets)).groups(),
            vec!["Staging".to_owned()]
        );

        // a file from before groups were a list: only the hosts know their group
        std::fs::write(
            &path,
            r#"{"nextId":2,"hosts":[{"id":1,"name":"a","group":"Old","host":"h","user":"u","port":22,"enabled":true}]}"#,
        )
        .unwrap();
        assert_eq!(
            HostStore::open(path.clone(), secrets).groups(),
            vec!["Old".to_owned()]
        );
        let _ = std::fs::remove_file(path);
    }

    #[test]
    fn E11_C3_the_askpass_helper_reads_the_secret_from_the_environment_on_every_system() {
        let unix = askpass_script(false);
        assert!(unix.starts_with("#!/bin/sh"));
        assert!(unix.contains(SECRET_VARIABLE));
        let windows = askpass_script(true);
        assert!(windows.contains(&format!("$env:{SECRET_VARIABLE}")));
        assert!(windows.contains("powershell"));
        // the value is never in the file, only the name of the variable
        for script in [unix, windows] {
            assert!(!script.contains("hunter2"));
        }
        assert!(askpass_file_name().starts_with("ssh-askpass."));
    }
}
