//! The built-in `ssh` tool: runs one command on a host the user listed, through the system `ssh`
//! program. It never opens a password prompt and stores no credential: keys come from the user's
//! SSH agent or `~/.ssh/config`. The host key must already be known (strict checking).

use std::io::Read;
use std::path::PathBuf;
use std::process::{Command, Stdio};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use crate::provider::ToolDefinition;
use crate::tools::Tool;

const COMMAND_TIMEOUT: Duration = Duration::from_secs(30);
const CONNECT_TIMEOUT_SECONDS: &str = "10";
const OUTPUT_LIMIT: usize = 20_000;

/// A host the user allows the tool to reach.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SshHost {
    /// The name the model uses for the host.
    pub name: String,
    pub host: String,
    pub user: String,
    pub port: u16,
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
        } else {
            None
        }
    }
}

/// The saved hosts, kept in a JSON file in the app data folder.
pub struct HostStore {
    path: Option<PathBuf>,
    hosts: Mutex<Vec<SshHost>>,
}

impl HostStore {
    pub fn open(path: PathBuf) -> Self {
        let hosts = std::fs::read_to_string(&path)
            .ok()
            .and_then(|text| serde_json::from_str(&text).ok())
            .unwrap_or_default();
        Self {
            path: Some(path),
            hosts: Mutex::new(hosts),
        }
    }

    #[cfg(test)]
    pub fn in_memory(hosts: Vec<SshHost>) -> Self {
        Self {
            path: None,
            hosts: Mutex::new(hosts),
        }
    }

    pub fn list(&self) -> Vec<SshHost> {
        self.hosts
            .lock()
            .map(|hosts| hosts.clone())
            .unwrap_or_default()
    }

    /// Replaces the whole list after checking every entry and the names for duplicates.
    pub fn save(&self, hosts: Vec<SshHost>) -> Result<(), String> {
        for (index, host) in hosts.iter().enumerate() {
            if let Some(problem) = host.problem() {
                return Err(format!("{}: {problem}", host.name));
            }
            if hosts[..index]
                .iter()
                .any(|earlier| earlier.name == host.name)
            {
                return Err(format!("There are two hosts named \"{}\".", host.name));
            }
        }
        if let Some(path) = &self.path {
            let text = serde_json::to_string_pretty(&hosts).map_err(|error| error.to_string())?;
            std::fs::write(path, text).map_err(|error| error.to_string())?;
        }
        *self
            .hosts
            .lock()
            .map_err(|_| "the host list is unavailable".to_owned())? = hosts;
        Ok(())
    }

    fn find_enabled(&self, name: &str) -> Option<SshHost> {
        self.list()
            .into_iter()
            .find(|host| host.enabled && (host.name == name || host.host == name))
    }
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
    fn run(&self, arguments: &[String]) -> Result<ProcessOutput, String>;
}

/// Starts the system `ssh`.
pub struct SystemSsh;

impl Runner for SystemSsh {
    fn run(&self, arguments: &[String]) -> Result<ProcessOutput, String> {
        run_process("ssh", arguments, COMMAND_TIMEOUT, OUTPUT_LIMIT)
    }
}

/// Runs a program with no input, a time limit and an output limit (stdout and stderr together).
pub fn run_process(
    program: &str,
    arguments: &[String],
    timeout: Duration,
    limit: usize,
) -> Result<ProcessOutput, String> {
    let mut child = Command::new(program)
        .args(arguments)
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

/// The arguments for a command on a host: batch mode (no prompt of any kind), strict host key
/// checking and a connect time limit. The command comes after `--` so it can never be an option.
fn ssh_arguments(host: &SshHost, command: &str) -> Vec<String> {
    let mut arguments: Vec<String> = [
        "-o",
        "BatchMode=yes",
        "-o",
        "StrictHostKeyChecking=yes",
        "-o",
        "PasswordAuthentication=no",
        "-o",
        "KbdInteractiveAuthentication=no",
        "-o",
    ]
    .map(str::to_owned)
    .into();
    arguments.push(format!("ConnectTimeout={CONNECT_TIMEOUT_SECONDS}"));
    arguments.extend([
        "-p".to_owned(),
        host.port.to_string(),
        "-l".to_owned(),
        host.user.clone(),
    ]);
    arguments.extend([host.host.clone(), "--".to_owned(), command.to_owned()]);
    arguments
}

/// A failure of `ssh` itself (status 255) in plain words.
fn describe_ssh_failure(text: &str) -> String {
    let lower = text.to_lowercase();
    if lower.contains("host key verification failed")
        || lower.contains("remote host identification has changed")
    {
        "The host key is unknown or has changed, so the command was not run. Check the host in Settings before trying again.".to_owned()
    } else if lower.contains("permission denied") {
        "The login was refused. Keys must come from your SSH agent or SSH setup; no password is asked.".to_owned()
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

/// Connects to the host and runs the harmless `true`; no command of the user or the model runs.
pub fn test_host(runner: &dyn Runner, host: &SshHost) -> HostTest {
    if let Some(problem) = host.problem() {
        return HostTest::Failed { message: problem };
    }
    match runner.run(&ssh_arguments(host, "true")) {
        Err(message) => HostTest::Failed { message },
        Ok(output) if output.status == Some(0) => HostTest::Ok {
            message: "It works: the host answered and the login was accepted.".to_owned(),
        },
        Ok(output) if output.status == Some(255) => {
            let lower = output.text.to_lowercase();
            let message = describe_ssh_failure(&output.text);
            if lower.contains("identification has changed") {
                HostTest::KeyChanged { message: "The host key has changed since you trusted it. This can mean the host was rebuilt or that someone is in the way. Nothing was run.".to_owned() }
            } else if lower.contains("host key verification failed") {
                HostTest::UnknownKey { message: "The host key is not known yet. You can trust it after checking the fingerprint with the host's owner.".to_owned() }
            } else {
                HostTest::Failed { message }
            }
        }
        Ok(output) => HostTest::Failed {
            message: format!("The check ended with status {:?}.", output.status),
        },
    }
}

/// The key lines of an `ssh-keyscan` answer (comment lines dropped).
fn key_lines(scan: &str) -> Vec<&str> {
    scan.lines()
        .filter(|line| !line.trim().is_empty() && !line.starts_with('#'))
        .collect()
}

impl HostStore {
    /// Adds the host's current key to the user's known hosts. Called only after the user confirmed
    /// that exact host in the app; the tool itself never accepts a key.
    pub fn accept_host_key(&self, name: &str) -> Result<(), String> {
        use std::io::Write;
        let host = self
            .list()
            .into_iter()
            .find(|host| host.name == name)
            .ok_or("That host is not in the list.")?;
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

impl Tool for SshTool {
    fn definition(&self) -> ToolDefinition {
        ToolDefinition {
            name: "ssh".to_owned(),
            description: "Run one shell command on a host the user has listed, over SSH. Only listed hosts work.".to_owned(),
            parameters: json!({
                "type": "object",
                "properties": {
                    "host": { "type": "string", "description": "The name of a listed host" },
                    "command": { "type": "string", "description": "The command to run" },
                },
                "required": ["host", "command"],
            }),
        }
    }

    fn run(&self, arguments: &Value) -> Result<String, String> {
        let name = arguments["host"].as_str().unwrap_or_default();
        let command = arguments["command"].as_str().unwrap_or_default();
        if command.trim().is_empty() {
            return Err("There is no command to run.".to_owned());
        }
        let host = self.hosts.find_enabled(name).ok_or_else(|| {
            format!("The host \"{name}\" is not in the list of allowed hosts, so nothing was run.")
        })?;

        let output = self.runner.run(&ssh_arguments(&host, command))?;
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

    fn host(name: &str, enabled: bool) -> SshHost {
        SshHost {
            name: name.to_owned(),
            host: format!("{name}.example"),
            user: "ops".to_owned(),
            port: 22,
            enabled,
        }
    }

    struct Fake {
        calls: Arc<StdMutex<Vec<Vec<String>>>>,
        reply: ProcessOutput,
    }

    impl Runner for Fake {
        fn run(&self, arguments: &[String]) -> Result<ProcessOutput, String> {
            self.calls.lock().unwrap().push(arguments.to_vec());
            Ok(ProcessOutput {
                status: self.reply.status,
                text: self.reply.text.clone(),
                cut: self.reply.cut,
            })
        }
    }

    fn tool(
        hosts: Vec<SshHost>,
        status: i32,
        text: &str,
        cut: bool,
    ) -> (SshTool, Arc<StdMutex<Vec<Vec<String>>>>) {
        let calls = Arc::new(StdMutex::new(Vec::new()));
        let runner = Fake {
            calls: Arc::clone(&calls),
            reply: ProcessOutput {
                status: Some(status),
                text: text.to_owned(),
                cut,
            },
        };
        let store = Arc::new(HostStore::in_memory(hosts));
        (SshTool::new(store, Box::new(runner)), calls)
    }

    #[test]
    fn E06_C9_a_host_that_is_not_listed_or_is_off_is_refused_without_a_connection() {
        let (tool, calls) = tool(vec![host("db1", true), host("off", false)], 0, "x", false);
        for name in ["other", "off"] {
            let error = tool
                .run(&json!({ "host": name, "command": "uptime" }))
                .unwrap_err();
            assert!(error.contains("not in the list of allowed hosts"));
        }
        assert!(calls.lock().unwrap().is_empty());
    }

    #[test]
    fn E06_C25_the_tool_does_nothing_for_a_host_that_is_switched_off() {
        let (tool, calls) = tool(vec![host("off", false)], 0, "x", false);
        assert!(
            tool.run(&json!({ "host": "off", "command": "uptime" }))
                .is_err()
        );
        assert!(calls.lock().unwrap().is_empty());
    }

    #[test]
    fn E06_C10_C13_the_command_runs_in_batch_mode_after_the_options() {
        let (tool, calls) = tool(vec![host("db1", true)], 0, "up 3 days", false);
        let result = tool
            .run(&json!({ "host": "db1", "command": "uptime -p" }))
            .unwrap();
        assert_eq!(result, "up 3 days");
        let arguments = calls.lock().unwrap()[0].clone();
        assert!(
            arguments
                .windows(2)
                .any(|pair| pair == ["-o", "BatchMode=yes"])
        );
        assert!(
            arguments
                .windows(2)
                .any(|pair| pair == ["-o", "PasswordAuthentication=no"])
        );
        let tail = &arguments[arguments.len() - 3..];
        assert_eq!(tail, ["db1.example", "--", "uptime -p"]);
    }

    #[test]
    fn E06_C11_an_unknown_or_changed_host_key_stops_the_command_with_the_reason() {
        let (tool, _) = tool(
            vec![host("db1", true)],
            255,
            "Host key verification failed.",
            false,
        );
        let error = tool
            .run(&json!({ "host": "db1", "command": "uptime" }))
            .unwrap_err();
        assert!(error.contains("host key is unknown or has changed"));
    }

    #[test]
    fn E06_C13_a_refused_login_is_reported_and_no_password_is_asked() {
        let (tool, _) = tool(
            vec![host("db1", true)],
            255,
            "ops@db1: Permission denied (publickey).",
            false,
        );
        let error = tool
            .run(&json!({ "host": "db1", "command": "uptime" }))
            .unwrap_err();
        assert!(error.contains("login was refused"));
    }

    #[test]
    fn E06_C12_cut_output_says_so_and_a_failing_command_shows_its_status() {
        let (cut, _) = tool(vec![host("db1", true)], 0, "lots", true);
        let text = cut
            .run(&json!({ "host": "db1", "command": "dmesg" }))
            .unwrap();
        assert!(text.contains("[output cut at the size limit]"));
        let (failing, _) = tool(vec![host("db1", true)], 2, "nope", false);
        let text = failing
            .run(&json!({ "host": "db1", "command": "false" }))
            .unwrap();
        assert!(text.contains("[exit status 2]"));
    }

    #[test]
    fn E06_C12_a_command_that_runs_too_long_is_stopped() {
        let error =
            run_process("sleep", &["5".to_owned()], Duration::from_millis(200), 100).unwrap_err();
        assert!(error.contains("was stopped"));
    }

    #[test]
    fn E06_C12_output_beyond_the_limit_is_cut() {
        let arguments = ["-c".to_owned(), "yes x | head -c 5000".to_owned()];
        let output = run_process("sh", &arguments, Duration::from_secs(5), 100).unwrap();
        assert_eq!(output.text.len(), 100);
        assert!(output.cut);
    }

    #[test]
    fn E06_C26_the_test_of_a_host_explains_each_outcome_in_plain_words() {
        let answer = |status: i32, text: &str| {
            let runner = Fake {
                calls: Arc::new(StdMutex::new(Vec::new())),
                reply: ProcessOutput {
                    status: Some(status),
                    text: text.to_owned(),
                    cut: false,
                },
            };
            test_host(&runner, &host("db1", true))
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
        let calls = Arc::new(StdMutex::new(Vec::new()));
        let runner = Fake {
            calls: Arc::clone(&calls),
            reply: ProcessOutput {
                status: Some(0),
                text: String::new(),
                cut: false,
            },
        };
        test_host(&runner, &host("db1", true));
        assert_eq!(calls.lock().unwrap()[0].last().unwrap(), "true");
    }

    #[test]
    fn E06_C11_only_key_lines_of_a_scan_are_kept() {
        let scan = "# db1.example:22 SSH-2.0\ndb1.example ssh-ed25519 AAAA\n\n";
        assert_eq!(key_lines(scan), vec!["db1.example ssh-ed25519 AAAA"]);
    }

    #[test]
    fn E06_C24_hosts_are_checked_and_kept() {
        let store = HostStore::in_memory(Vec::new());
        assert!(
            store
                .save(vec![host("a", true), host("a", true)])
                .unwrap_err()
                .contains("two hosts")
        );
        let mut bad = host("b", true);
        bad.host = "-oProxyCommand=x".to_owned();
        assert!(store.save(vec![bad]).is_err());
        store.save(vec![host("a", true)]).unwrap();
        assert_eq!(store.list().len(), 1);
    }

    #[test]
    fn E06_C30_saved_hosts_are_read_again_after_a_restart() {
        let path = std::env::temp_dir().join(format!("hosts-{}.json", uuid::Uuid::new_v4()));
        HostStore::open(path.clone())
            .save(vec![host("db1", true)])
            .unwrap();
        let reopened = HostStore::open(path.clone());
        assert_eq!(reopened.list(), vec![host("db1", true)]);
        let _ = std::fs::remove_file(path);
    }
}
