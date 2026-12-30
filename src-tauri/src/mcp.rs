//! The built-in MCP client. It connects only to servers the user added and switched on, over a
//! child process (stdio) or HTTP, and offers their tools to the model through the tool registry.
//! Only tools are used: no resources and no prompts.

use std::collections::HashMap;
use std::io::{BufRead, BufReader, Write};
use std::path::PathBuf;
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::mpsc::{Receiver, channel};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use crate::provider::ToolDefinition;
use crate::tools::ToolSet;

const REQUEST_TIMEOUT: Duration = Duration::from_secs(30);
const PROTOCOL_VERSION: &str = "2025-03-26";

/// An MCP server the user added.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct McpServer {
    pub name: String,
    /// `stdio` or `http`.
    pub transport: String,
    /// stdio: the program to start.
    #[serde(default)]
    pub command: String,
    #[serde(default)]
    pub args: Vec<String>,
    /// http: the address of the server.
    #[serde(default)]
    pub url: String,
    pub enabled: bool,
}

impl McpServer {
    /// Why the entry cannot be saved, or `None` when it is fine.
    pub fn problem(&self) -> Option<String> {
        if self.name.trim().is_empty() {
            return Some("The name is empty.".to_owned());
        }
        match self.transport.as_str() {
            "stdio" if self.command.trim().is_empty() => Some("The command is empty.".to_owned()),
            "stdio" => None,
            "http" if self.url.starts_with("http://") || self.url.starts_with("https://") => None,
            "http" => Some("The address must start with http:// or https://.".to_owned()),
            _ => Some("The kind must be stdio or http.".to_owned()),
        }
    }
}

/// One open conversation with a server.
trait Connection: Send {
    fn request(&mut self, method: &str, params: Value) -> Result<Value, String>;
    fn notify(&mut self, method: &str, params: Value) -> Result<(), String>;
}

/// The result of a JSON-RPC answer: its `result`, or the server's error message.
fn result_of(answer: &Value) -> Result<Value, String> {
    match answer.get("error") {
        Some(error) => Err(error["message"]
            .as_str()
            .unwrap_or("the server reported an error")
            .to_owned()),
        None => Ok(answer["result"].clone()),
    }
}

struct StdioConnection {
    child: Child,
    input: ChildStdin,
    output: Receiver<Value>,
    next_id: u64,
}

impl StdioConnection {
    fn start(server: &McpServer) -> Result<Self, String> {
        let mut child = Command::new(&server.command)
            .args(&server.args)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()
            .map_err(|error| format!("Could not start \"{}\": {error}", server.command))?;
        let input = child.stdin.take().ok_or("The server has no input.")?;
        let stdout = child.stdout.take().ok_or("The server has no output.")?;
        let (sender, output) = channel();
        std::thread::spawn(move || {
            for line in BufReader::new(stdout).lines().map_while(Result::ok) {
                if let Ok(message) = serde_json::from_str::<Value>(&line)
                    && sender.send(message).is_err()
                {
                    return;
                }
            }
        });
        Ok(Self {
            child,
            input,
            output,
            next_id: 1,
        })
    }

    fn send(&mut self, message: &Value) -> Result<(), String> {
        writeln!(self.input, "{message}")
            .and_then(|()| self.input.flush())
            .map_err(|_| "The server is not running any more.".to_owned())
    }
}

impl Connection for StdioConnection {
    fn request(&mut self, method: &str, params: Value) -> Result<Value, String> {
        let id = self.next_id;
        self.next_id += 1;
        self.send(&json!({ "jsonrpc": "2.0", "id": id, "method": method, "params": params }))?;
        loop {
            let message = self
                .output
                .recv_timeout(REQUEST_TIMEOUT)
                .map_err(|_| "The server did not answer in time or stopped.".to_owned())?;
            if message["id"] == json!(id) {
                return result_of(&message);
            }
        }
    }

    fn notify(&mut self, method: &str, params: Value) -> Result<(), String> {
        self.send(&json!({ "jsonrpc": "2.0", "method": method, "params": params }))
    }
}

impl Drop for StdioConnection {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

struct HttpConnection {
    url: String,
    session: Option<String>,
    next_id: u64,
}

impl HttpConnection {
    fn post(&mut self, body: &Value) -> Result<String, String> {
        let agent: ureq::Agent = ureq::Agent::config_builder()
            .http_status_as_error(false)
            .timeout_global(Some(REQUEST_TIMEOUT))
            .build()
            .into();
        let mut request = agent
            .post(&self.url)
            .header("Accept", "application/json, text/event-stream");
        if let Some(session) = &self.session {
            request = request.header("Mcp-Session-Id", session);
        }
        let mut response = request
            .send_json(body)
            .map_err(|_| "The server could not be reached.".to_owned())?;
        if !response.status().is_success() {
            return Err(format!(
                "The server answered with status {}.",
                response.status().as_u16()
            ));
        }
        if let Some(session) = response
            .headers()
            .get("Mcp-Session-Id")
            .and_then(|v| v.to_str().ok())
        {
            self.session = Some(session.to_owned());
        }
        response
            .body_mut()
            .read_to_string()
            .map_err(|_| "The answer could not be read.".to_owned())
    }
}

/// The answer in a body that is either one JSON message or a server-sent event stream.
fn message_with_id(body: &str, id: u64) -> Option<Value> {
    let candidates =
        std::iter::once(body.trim()).chain(body.lines().filter_map(|l| l.strip_prefix("data:")));
    candidates
        .filter_map(|text| serde_json::from_str::<Value>(text.trim()).ok())
        .find(|message| message["id"] == json!(id))
}

impl Connection for HttpConnection {
    fn request(&mut self, method: &str, params: Value) -> Result<Value, String> {
        let id = self.next_id;
        self.next_id += 1;
        let body =
            self.post(&json!({ "jsonrpc": "2.0", "id": id, "method": method, "params": params }))?;
        let message =
            message_with_id(&body, id).ok_or("The server gave no answer to the request.")?;
        result_of(&message)
    }

    fn notify(&mut self, method: &str, params: Value) -> Result<(), String> {
        self.post(&json!({ "jsonrpc": "2.0", "method": method, "params": params }))
            .map(|_| ())
    }
}

/// A tool a server offers.
#[derive(Debug, Clone, PartialEq)]
pub struct McpTool {
    pub name: String,
    pub description: String,
    pub schema: Value,
}

/// Opens the server and finishes the MCP handshake.
fn connect(server: &McpServer) -> Result<Box<dyn Connection>, String> {
    let mut connection: Box<dyn Connection> = match server.transport.as_str() {
        "stdio" => Box::new(StdioConnection::start(server)?),
        _ => Box::new(HttpConnection {
            url: server.url.clone(),
            session: None,
            next_id: 1,
        }),
    };
    connection.request(
        "initialize",
        json!({
            "protocolVersion": PROTOCOL_VERSION,
            "capabilities": {},
            "clientInfo": { "name": "my-gpt-desktop", "version": env!("CARGO_PKG_VERSION") },
        }),
    )?;
    connection.notify("notifications/initialized", json!({}))?;
    Ok(connection)
}

fn list_tools(connection: &mut dyn Connection) -> Result<Vec<McpTool>, String> {
    let result = connection.request("tools/list", json!({}))?;
    Ok(result["tools"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|tool| {
            Some(McpTool {
                name: tool["name"].as_str()?.to_owned(),
                description: tool["description"].as_str().unwrap_or_default().to_owned(),
                schema: tool
                    .get("inputSchema")
                    .cloned()
                    .unwrap_or_else(|| json!({ "type": "object" })),
            })
        })
        .collect())
}

fn call_tool(
    connection: &mut dyn Connection,
    name: &str,
    arguments: &Value,
) -> Result<String, String> {
    let result = connection.request(
        "tools/call",
        json!({ "name": name, "arguments": arguments }),
    )?;
    let text = result["content"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|part| part["text"].as_str())
        .collect::<Vec<_>>()
        .join("\n");
    if result["isError"].as_bool() == Some(true) {
        Err(text)
    } else {
        Ok(text)
    }
}

/// The name the model sees: the server name in front, so two servers never clash.
fn registry_name(server: &str, tool: &str) -> String {
    let clean = |text: &str| -> String {
        text.chars()
            .map(|c| {
                if c.is_ascii_alphanumeric() || c == '-' {
                    c
                } else {
                    '_'
                }
            })
            .collect()
    };
    let mut name = format!("mcp_{}_{}", clean(server), clean(tool));
    name.truncate(64);
    name
}

/// Connects to a server, lists its tools and closes it again. Never calls a tool.
pub fn probe(server: &McpServer) -> Result<Vec<String>, String> {
    if let Some(problem) = server.problem() {
        return Err(problem);
    }
    let mut connection = connect(server)?;
    Ok(list_tools(connection.as_mut())?
        .into_iter()
        .map(|tool| tool.name)
        .collect())
}

struct Live {
    connection: Mutex<Box<dyn Connection>>,
    tools: Vec<McpTool>,
}

/// The servers of the user, their open connections and their last error.
pub struct McpManager {
    path: Option<PathBuf>,
    servers: Mutex<Vec<McpServer>>,
    live: Mutex<HashMap<String, Arc<Live>>>,
    errors: Mutex<HashMap<String, String>>,
    /// Held while a server is opened, so answers running side by side open it once.
    connecting: Mutex<()>,
}

impl McpManager {
    pub fn open(path: PathBuf) -> Self {
        let servers = std::fs::read_to_string(&path)
            .ok()
            .and_then(|text| serde_json::from_str(&text).ok())
            .unwrap_or_default();
        Self {
            path: Some(path),
            servers: Mutex::new(servers),
            live: Mutex::default(),
            errors: Mutex::default(),
            connecting: Mutex::default(),
        }
    }

    #[cfg(test)]
    fn in_memory(servers: Vec<McpServer>) -> Self {
        Self {
            path: None,
            servers: Mutex::new(servers),
            live: Mutex::default(),
            errors: Mutex::default(),
            connecting: Mutex::default(),
        }
    }

    pub fn list(&self) -> Vec<McpServer> {
        self.servers
            .lock()
            .map(|servers| servers.clone())
            .unwrap_or_default()
    }

    /// The last error of each server, by name.
    pub fn errors(&self) -> HashMap<String, String> {
        self.errors
            .lock()
            .map(|errors| errors.clone())
            .unwrap_or_default()
    }

    /// Replaces the list after checking it; every connection is closed so the new setup starts clean.
    pub fn save(&self, servers: Vec<McpServer>) -> Result<(), String> {
        for (index, server) in servers.iter().enumerate() {
            if let Some(problem) = server.problem() {
                return Err(format!("{}: {problem}", server.name));
            }
            if servers[..index]
                .iter()
                .any(|earlier| earlier.name == server.name)
            {
                return Err(format!("There are two servers named \"{}\".", server.name));
            }
        }
        if let Some(path) = &self.path {
            let text = serde_json::to_string_pretty(&servers).map_err(|error| error.to_string())?;
            std::fs::write(path, text).map_err(|error| error.to_string())?;
        }
        *self
            .servers
            .lock()
            .map_err(|_| "the server list is unavailable".to_owned())? = servers;
        self.live
            .lock()
            .map_err(|_| "connections are unavailable".to_owned())?
            .clear();
        self.errors
            .lock()
            .map_err(|_| "errors are unavailable".to_owned())?
            .clear();
        Ok(())
    }

    /// Opens every enabled server that is not open yet. A failure is kept as that server's error
    /// and does not touch the others.
    fn is_known(&self, name: &str) -> bool {
        self.live.lock().is_ok_and(|live| live.contains_key(name))
            || self
                .errors
                .lock()
                .is_ok_and(|errors| errors.contains_key(name))
    }

    fn ensure_connected(&self) {
        for server in self.list().into_iter().filter(|server| server.enabled) {
            if self.is_known(&server.name) {
                continue;
            }
            let _opening = self
                .connecting
                .lock()
                .unwrap_or_else(std::sync::PoisonError::into_inner);
            // Another answer may have opened it while this one waited.
            if self.is_known(&server.name) {
                continue;
            }
            let opened = connect(&server).and_then(|mut connection| {
                let tools = list_tools(connection.as_mut())?;
                Ok(Live {
                    connection: Mutex::new(connection),
                    tools,
                })
            });
            match opened {
                Ok(live) => {
                    if let Ok(mut map) = self.live.lock() {
                        map.insert(server.name.clone(), Arc::new(live));
                    }
                }
                Err(error) => {
                    if let Ok(mut map) = self.errors.lock() {
                        map.insert(server.name.clone(), error);
                    }
                }
            }
        }
    }

    fn enabled_live(&self) -> Vec<(String, Arc<Live>)> {
        let enabled: Vec<String> = self
            .list()
            .into_iter()
            .filter(|s| s.enabled)
            .map(|s| s.name)
            .collect();
        let Ok(live) = self.live.lock() else {
            return Vec::new();
        };
        enabled
            .into_iter()
            .filter_map(|name| live.get(&name).map(|l| (name, Arc::clone(l))))
            .collect()
    }
}

impl ToolSet for McpManager {
    fn definitions(&self) -> Vec<ToolDefinition> {
        self.ensure_connected();
        self.enabled_live()
            .into_iter()
            .flat_map(|(server, live)| {
                live.tools
                    .iter()
                    .map(|tool| ToolDefinition {
                        name: registry_name(&server, &tool.name),
                        description: tool.description.clone(),
                        parameters: tool.schema.clone(),
                    })
                    .collect::<Vec<_>>()
            })
            .collect()
    }

    fn call(&self, name: &str, arguments: &Value) -> Option<Result<String, String>> {
        let (live, tool) = self.enabled_live().into_iter().find_map(|(server, live)| {
            let tool = live
                .tools
                .iter()
                .find(|tool| registry_name(&server, &tool.name) == name)?
                .name
                .clone();
            Some((live, tool))
        })?;
        let mut connection = match live.connection.lock() {
            Ok(connection) => connection,
            Err(_) => return Some(Err("The server connection is unavailable.".to_owned())),
        };
        Some(call_tool(connection.as_mut(), &tool, arguments))
    }
}

#[cfg(test)]
#[allow(non_snake_case)]
mod tests {
    use std::io::Read;
    use std::net::TcpListener;

    use super::*;

    /// A minimal MCP server over stdio, written in Python so the test needs no extra program.
    const FAKE_SERVER: &str = r#"
import sys, json
for line in sys.stdin:
    m = json.loads(line)
    if "id" not in m:
        continue
    method = m["method"]
    if method == "initialize":
        r = {"protocolVersion": "2025-03-26", "capabilities": {}, "serverInfo": {"name": "fake", "version": "1"}}
    elif method == "tools/list":
        r = {"tools": [{"name": "echo", "description": "Repeat", "inputSchema": {"type": "object"}}]}
    elif method == "tools/call":
        r = {"content": [{"type": "text", "text": "echo:" + m["params"]["arguments"].get("text", "")}]}
    else:
        r = {}
    print(json.dumps({"jsonrpc": "2.0", "id": m["id"], "result": r}), flush=True)
"#;

    fn stdio(name: &str, enabled: bool) -> McpServer {
        McpServer {
            name: name.to_owned(),
            transport: "stdio".to_owned(),
            command: "python3".to_owned(),
            args: vec!["-c".to_owned(), FAKE_SERVER.to_owned()],
            url: String::new(),
            enabled,
        }
    }

    #[test]
    fn E21_C17_two_answers_asking_for_the_tools_at_once_start_a_server_once() {
        let dir = tempfile::tempdir().unwrap();
        let log = dir.path().join("starts.txt");
        let script = format!(
            "open({:?}, 'a').write('x\\n')\n{}",
            log.to_string_lossy(),
            FAKE_SERVER
        );
        let mut server = stdio("once", true);
        server.args = vec!["-c".to_owned(), script];
        let manager = Arc::new(McpManager::in_memory(vec![server]));
        let handles: Vec<_> = (0..4)
            .map(|_| {
                let manager = Arc::clone(&manager);
                std::thread::spawn(move || manager.definitions().len())
            })
            .collect();
        for handle in handles {
            assert_eq!(handle.join().unwrap(), 1);
        }
        let starts = std::fs::read_to_string(&log).unwrap().lines().count();
        assert_eq!(starts, 1);
    }

    #[test]
    fn E06_C16_a_stdio_server_is_started_and_its_tools_are_listed() {
        assert_eq!(
            probe(&stdio("fake", true)).unwrap(),
            vec!["echo".to_owned()]
        );
    }

    #[test]
    fn E06_C18_server_tools_are_in_the_set_under_a_name_with_the_server_in_it() {
        let manager = McpManager::in_memory(vec![stdio("one", true), stdio("two", true)]);
        let names: Vec<String> = manager.definitions().into_iter().map(|d| d.name).collect();
        assert_eq!(
            names,
            vec!["mcp_one_echo".to_owned(), "mcp_two_echo".to_owned()]
        );
        let answer = manager
            .call("mcp_two_echo", &json!({ "text": "hi" }))
            .unwrap();
        assert_eq!(answer, Ok("echo:hi".to_owned()));
        assert!(manager.call("other", &json!({})).is_none());
    }

    #[test]
    fn E06_C20_a_server_that_is_off_is_never_started() {
        let manager = McpManager::in_memory(vec![stdio("off", false)]);
        assert!(manager.definitions().is_empty());
        assert!(manager.live.lock().unwrap().is_empty());
        assert!(manager.errors().is_empty());
    }

    #[test]
    fn E06_C19_a_server_that_cannot_start_is_an_error_and_the_others_still_work() {
        let mut broken = stdio("broken", true);
        broken.command = "/no/such/program".to_owned();
        let manager = McpManager::in_memory(vec![broken, stdio("good", true)]);
        let names: Vec<String> = manager.definitions().into_iter().map(|d| d.name).collect();
        assert_eq!(names, vec!["mcp_good_echo".to_owned()]);
        assert!(manager.errors()["broken"].contains("Could not start"));
    }

    #[test]
    fn E06_C19_a_server_that_exits_is_reported_when_called() {
        let mut dying = stdio("dying", true);
        dying.args = vec!["-c".to_owned(), "import sys\nsys.exit(0)".to_owned()];
        let error = probe(&dying).unwrap_err();
        assert!(error.contains("stopped") || error.contains("not running"));
    }

    fn http_server(body: &'static str, content_type: &'static str) -> String {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        std::thread::spawn(move || {
            for stream in listener.incoming().flatten() {
                let mut stream = stream;
                let mut received = Vec::new();
                let mut chunk = [0u8; 2048];
                // the request is small: read until the body (after the blank line) is complete
                while let Ok(count) = stream.read(&mut chunk) {
                    received.extend_from_slice(&chunk[..count]);
                    let text = String::from_utf8_lossy(&received).into_owned();
                    if count == 0 {
                        break;
                    }
                    if let Some(end) = text.find("\r\n\r\n") {
                        let length = text[..end]
                            .lines()
                            .find_map(|l| {
                                l.to_ascii_lowercase()
                                    .strip_prefix("content-length:")
                                    .map(|v| v.trim().parse::<usize>().unwrap_or(0))
                            })
                            .unwrap_or(0);
                        if received.len() >= end + 4 + length {
                            break;
                        }
                    }
                }
                let text = String::from_utf8_lossy(&received).into_owned();
                let reply = if text.contains("\"initialize\"") {
                    r#"{"jsonrpc":"2.0","id":1,"result":{"protocolVersion":"2025-03-26","capabilities":{}}}"#
                } else if text.contains("tools/list") {
                    body
                } else {
                    ""
                };
                let (status, kind) = if reply.is_empty() {
                    ("202 Accepted", "text/plain")
                } else {
                    (
                        "200 OK",
                        if text.contains("tools/list") {
                            content_type
                        } else {
                            "application/json"
                        },
                    )
                };
                let _ = write!(
                    stream,
                    "HTTP/1.1 {status}\r\nContent-Type: {kind}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{reply}",
                    reply.len()
                );
            }
        });
        format!("http://127.0.0.1:{port}/mcp")
    }

    fn http(url: String) -> McpServer {
        McpServer {
            name: "web".into(),
            transport: "http".into(),
            command: String::new(),
            args: vec![],
            url,
            enabled: true,
        }
    }

    #[test]
    fn E06_C17_an_http_server_answering_with_json_can_be_connected() {
        let url = http_server(
            r#"{"jsonrpc":"2.0","id":2,"result":{"tools":[{"name":"ping"}]}}"#,
            "application/json",
        );
        assert_eq!(probe(&http(url)).unwrap(), vec!["ping".to_owned()]);
    }

    #[test]
    fn E06_C17_an_http_server_answering_with_an_event_stream_can_be_connected() {
        let url = http_server(
            "event: message\ndata: {\"jsonrpc\":\"2.0\",\"id\":2,\"result\":{\"tools\":[{\"name\":\"ping\"}]}}\n\n",
            "text/event-stream",
        );
        assert_eq!(probe(&http(url)).unwrap(), vec!["ping".to_owned()]);
    }

    #[test]
    fn E06_C29_entries_are_checked_and_names_are_unique() {
        let manager = McpManager::in_memory(Vec::new());
        let mut no_command = stdio("a", true);
        no_command.command = String::new();
        assert!(manager.save(vec![no_command]).is_err());
        assert!(manager.save(vec![http("ftp://x".into())]).is_err());
        assert!(
            manager
                .save(vec![stdio("a", true), stdio("a", true)])
                .unwrap_err()
                .contains("two servers")
        );
        manager.save(vec![stdio("a", true)]).unwrap();
        assert_eq!(manager.list().len(), 1);
    }

    #[test]
    fn E06_C30_saved_servers_are_read_again_after_a_restart() {
        let path = std::env::temp_dir().join(format!("servers-{}.json", uuid::Uuid::new_v4()));
        McpManager::open(path.clone())
            .save(vec![stdio("a", true)])
            .unwrap();
        assert_eq!(
            McpManager::open(path.clone()).list(),
            vec![stdio("a", true)]
        );
        let _ = std::fs::remove_file(path);
    }

    /// Needs network and node: `cargo test -- --ignored real_mcp_server`. The folder is given by
    /// the environment variable MCP_REAL_DIR.
    #[test]
    #[ignore]
    fn E06_C22_real_mcp_server_lists_and_calls_a_tool() {
        let directory = std::env::var("MCP_REAL_DIR").expect("set MCP_REAL_DIR");
        let server = McpServer {
            name: "files".to_owned(),
            transport: "stdio".to_owned(),
            command: std::env::var("MCP_REAL_NPX").unwrap_or_else(|_| "npx".to_owned()),
            args: vec![
                "-y".into(),
                "@modelcontextprotocol/server-filesystem".into(),
                directory.clone(),
            ],
            url: String::new(),
            enabled: true,
        };
        let manager = McpManager::in_memory(vec![server]);
        let names: Vec<String> = manager.definitions().into_iter().map(|d| d.name).collect();
        println!("tools: {names:?}");
        assert!(
            names.iter().any(|name| name == "mcp_files_list_directory"),
            "{:?} {:?}",
            names,
            manager.errors()
        );
        let listing = manager
            .call("mcp_files_list_directory", &json!({ "path": directory }))
            .unwrap()
            .unwrap();
        println!("listing: {listing}");
        assert!(listing.contains("note.txt"));
    }
}
