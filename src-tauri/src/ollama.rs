//! A local Ollama server: is it running, which models it has, and one question to it. A missing or
//! slow server is a normal state that comes back as a value, never as a crash. Prompts and answers
//! are never logged.

use std::io::BufRead;
use std::net::IpAddr;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use url::{Host, Url};

use crate::provider::{NormalizedEvent, ProviderError, RequestMessage};

/// A chat whose model id starts with this prefix is a local-only chat: it is answered by Ollama and
/// never reaches a cloud provider.
pub const MODEL_PREFIX: &str = "ollama:";

const STATUS_TIMEOUT: Duration = Duration::from_secs(3);
const ASK_TIMEOUT: Duration = Duration::from_secs(120);

/// What the status check found. `available: false` is not an error.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct OllamaStatus {
    pub available: bool,
    pub models: Vec<String>,
    /// The models in `models` that run on Ollama's servers, not on this computer.
    pub cloud_models: Vec<String>,
    /// A plain-words reason when it is not available.
    pub detail: Option<String>,
}

/// The outcome of a question: the answer, or why there is none.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct OllamaAnswer {
    pub text: Option<String>,
    pub error: Option<String>,
}

/// Whether the name of an Ollama model says it runs on Ollama's servers (`name:cloud`,
/// `name-cloud`), so text sent to it leaves this computer.
pub fn is_cloud_model(name: &str) -> bool {
    let name = name.trim().to_ascii_lowercase();
    name.ends_with(":cloud") || name.ends_with("-cloud")
}

/// The refusal for a cloud model that the user has not allowed, or `None` when the model may be used.
fn cloud_refusal(model: &str) -> String {
    format!(
        "{model} runs on Ollama's servers, not on this computer. Allow Ollama cloud models in Settings to use it."
    )
}

/// Whether a model id names a local model (see `MODEL_PREFIX`).
pub fn is_local_model(model: &str) -> bool {
    model.starts_with(MODEL_PREFIX)
}

/// Accepts the address of the server. Only a loopback address is allowed unless the user confirmed
/// a remote one, so text never leaves the machine by accident.
pub fn validate_base_url(address: &str, allow_remote: bool) -> Result<String, String> {
    let url = Url::parse(address.trim())
        .map_err(|_| "The Ollama address is not a valid URL.".to_owned())?;
    if !matches!(url.scheme(), "http" | "https") {
        return Err("The Ollama address must start with http:// or https://.".to_owned());
    }
    let is_loopback = match url.host() {
        Some(Host::Domain(name)) => name.eq_ignore_ascii_case("localhost"),
        Some(Host::Ipv4(ip)) => IpAddr::V4(ip).is_loopback(),
        Some(Host::Ipv6(ip)) => IpAddr::V6(ip).is_loopback(),
        None => return Err("The Ollama address has no host.".to_owned()),
    };
    if !is_loopback && !allow_remote {
        return Err(
            "Only an address on this computer is allowed. Confirm in Settings to use another one."
                .to_owned(),
        );
    }
    Ok(url.as_str().trim_end_matches('/').to_owned())
}

#[derive(Deserialize)]
struct Tags {
    models: Option<Vec<TagModel>>,
}

#[derive(Deserialize)]
struct TagModel {
    name: String,
    /// Set by Ollama for a model that is served from another host.
    remote_host: Option<String>,
}

/// The installed model names from an Ollama `/api/tags` response.
pub fn parse_models(body: &str) -> Vec<String> {
    serde_json::from_str::<Tags>(body)
        .ok()
        .and_then(|tags| tags.models)
        .map(|models| models.into_iter().map(|model| model.name).collect())
        .unwrap_or_default()
}

/// The models of an `/api/tags` response that run on Ollama's servers: by their name, or because
/// Ollama reports a remote host for them.
pub fn parse_cloud_models(body: &str) -> Vec<String> {
    serde_json::from_str::<Tags>(body)
        .ok()
        .and_then(|tags| tags.models)
        .map(|models| {
            models
                .into_iter()
                .filter(|model| {
                    is_cloud_model(&model.name)
                        || model
                            .remote_host
                            .as_deref()
                            .is_some_and(|host| !host.is_empty())
                })
                .map(|model| model.name)
                .collect()
        })
        .unwrap_or_default()
}

/// Stops a question to a cloud model that is not allowed. The name decides first; for any other
/// name the server's own list is asked, because a model can be remote under a plain name. When the
/// server cannot be asked the question itself will fail, so nothing is sent either way.
fn refuse_cloud(base: &str, model: &str, allow_cloud: bool, timeout: Duration) -> Option<String> {
    if allow_cloud {
        return None;
    }
    if is_cloud_model(model) {
        return Some(cloud_refusal(model));
    }
    let mut response = agent(timeout.min(STATUS_TIMEOUT))
        .get(format!("{base}/api/tags"))
        .call()
        .ok()?;
    let body = response.body_mut().read_to_string().ok()?;
    parse_cloud_models(&body)
        .iter()
        .any(|name| name == model)
        .then(|| cloud_refusal(model))
}

/// The answer text from an Ollama `/api/generate` response (stream off).
pub fn parse_answer(body: &str) -> Option<String> {
    serde_json::from_str::<Value>(body)
        .ok()?
        .get("response")?
        .as_str()
        .map(str::to_owned)
}

fn agent(timeout: Duration) -> ureq::Agent {
    ureq::Agent::config_builder()
        .http_status_as_error(false)
        .timeout_global(Some(timeout))
        .build()
        .into()
}

fn describe(error: &ureq::Error) -> String {
    match error {
        ureq::Error::Timeout(_) => "Ollama did not answer in time.".to_owned(),
        ureq::Error::Io(_) | ureq::Error::ConnectionFailed | ureq::Error::HostNotFound => {
            "Ollama is not running at this address.".to_owned()
        }
        _ => "Ollama could not be reached.".to_owned(),
    }
}

fn unavailable(detail: String) -> OllamaStatus {
    OllamaStatus {
        available: false,
        models: Vec::new(),
        cloud_models: Vec::new(),
        detail: Some(detail),
    }
}

/// Checks the server and lists its models. Never fails: a missing server is `available: false`.
pub fn status(address: &str, allow_remote: bool) -> OllamaStatus {
    status_with(address, allow_remote, STATUS_TIMEOUT)
}

fn status_with(address: &str, allow_remote: bool, timeout: Duration) -> OllamaStatus {
    let base = match validate_base_url(address, allow_remote) {
        Ok(base) => base,
        Err(reason) => return unavailable(reason),
    };
    let mut response = match agent(timeout).get(format!("{base}/api/tags")).call() {
        Ok(response) => response,
        Err(error) => return unavailable(describe(&error)),
    };
    if !response.status().is_success() {
        return unavailable("Ollama answered with an error.".to_owned());
    }
    match response.body_mut().read_to_string() {
        Ok(body) => OllamaStatus {
            available: true,
            models: parse_models(&body),
            cloud_models: parse_cloud_models(&body),
            detail: None,
        },
        Err(_) => unavailable("Ollama sent an answer that could not be read.".to_owned()),
    }
}

/// Asks one model one question (optionally about images, as base64 data) and waits for the whole answer. Never fails: the reason comes back
/// in the value.
pub fn ask(
    address: &str,
    allow_remote: bool,
    allow_cloud: bool,
    model: &str,
    prompt: &str,
    images: &[String],
) -> OllamaAnswer {
    ask_with(
        address,
        allow_remote,
        allow_cloud,
        model,
        prompt,
        images,
        ASK_TIMEOUT,
    )
}

fn ask_with(
    address: &str,
    allow_remote: bool,
    allow_cloud: bool,
    model: &str,
    prompt: &str,
    images: &[String],
    timeout: Duration,
) -> OllamaAnswer {
    let failed = |error: String| OllamaAnswer {
        text: None,
        error: Some(error),
    };
    let base = match validate_base_url(address, allow_remote) {
        Ok(base) => base,
        Err(reason) => return failed(reason),
    };
    if let Some(reason) = refuse_cloud(&base, model, allow_cloud, timeout) {
        return failed(reason);
    }
    let mut body = json!({ "model": model, "prompt": prompt, "stream": false });
    if !images.is_empty() {
        body["images"] = images.iter().map(|image| json!(image)).collect();
    }
    let mut response = match agent(timeout)
        .post(format!("{base}/api/generate"))
        .send_json(body)
    {
        Ok(response) => response,
        Err(error) => return failed(describe(&error)),
    };
    if !response.status().is_success() {
        return failed("Ollama answered with an error; is the model installed?".to_owned());
    }
    match response
        .body_mut()
        .read_to_string()
        .ok()
        .and_then(|text| parse_answer(&text))
    {
        Some(text) => OllamaAnswer {
            text: Some(text),
            error: None,
        },
        None => failed("Ollama sent an answer that could not be read.".to_owned()),
    }
}

/// The text of one line of a streamed Ollama chat answer, and whether it is the last line.
pub fn parse_chat_line(line: &str) -> Option<(String, bool)> {
    let value: Value = serde_json::from_str(line.trim()).ok()?;
    let text = value
        .pointer("/message/content")
        .and_then(Value::as_str)
        .unwrap_or_default()
        .to_owned();
    Some((
        text,
        value.get("done").and_then(Value::as_bool) == Some(true),
    ))
}

/// Streams the answer of a local model for a whole conversation, calling `on_event` with the text as
/// it arrives and `Done` at the end. Stops without `Done` once `cancel` is set.
pub fn stream_chat(
    address: &str,
    allow_remote: bool,
    allow_cloud: bool,
    model: &str,
    messages: &[RequestMessage],
    cancel: &AtomicBool,
    on_event: &mut dyn FnMut(NormalizedEvent),
) -> Result<(), ProviderError> {
    let base = validate_base_url(address, allow_remote).map_err(ProviderError::Network)?;
    if let Some(reason) = refuse_cloud(&base, model, allow_cloud, STATUS_TIMEOUT) {
        return Err(ProviderError::Network(reason));
    }
    let agent: ureq::Agent = ureq::Agent::config_builder()
        .http_status_as_error(false)
        .timeout_connect(Some(STATUS_TIMEOUT))
        .timeout_recv_response(Some(ASK_TIMEOUT))
        .build()
        .into();
    let wire: Vec<Value> = messages
        .iter()
        .map(|message| {
            let mut wire = json!({ "role": message.role, "content": message.content });
            if !message.images.is_empty() {
                wire["images"] = message
                    .images
                    .iter()
                    .map(|image| json!(image.data))
                    .collect();
            }
            wire
        })
        .collect();
    let mut response = agent
        .post(format!("{base}/api/chat"))
        .send_json(json!({ "model": model, "messages": wire, "stream": true }))
        .map_err(|error| ProviderError::Network(describe(&error)))?;
    if !response.status().is_success() {
        return Err(ProviderError::Network(
            "Ollama answered with an error; is the model installed?".to_owned(),
        ));
    }
    let mut lines = std::io::BufReader::new(response.body_mut().as_reader());
    let mut line = String::new();
    loop {
        if cancel.load(Ordering::Relaxed) {
            return Ok(());
        }
        line.clear();
        let read = lines
            .read_line(&mut line)
            .map_err(|_| ProviderError::Network("the answer from Ollama was cut off".to_owned()))?;
        if read == 0 {
            break;
        }
        let Some((text, done)) = parse_chat_line(&line) else {
            continue;
        };
        if !text.is_empty() {
            on_event(NormalizedEvent::TextDelta { text });
        }
        if done {
            break;
        }
    }
    on_event(NormalizedEvent::Done);
    Ok(())
}

#[cfg(test)]
#[allow(non_snake_case)]
mod tests {
    use std::io::{Read, Write};
    use std::net::TcpListener;

    use super::*;

    /// Serves one canned HTTP response on a free local port and returns the address.
    fn fake_server(status_line: &'static str, body: &'static str, delay: Duration) -> String {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        // every request gets the same answer: a model is checked against the server's own list
        // before a question is sent, so one test can make more than one request
        std::thread::spawn(move || {
            while let Ok((mut stream, _)) = listener.accept() {
                std::thread::spawn(move || {
                    read_whole_request(&mut stream);
                    std::thread::sleep(delay);
                    let _ = write!(
                        stream,
                        "HTTP/1.1 {status_line}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                        body.len()
                    );
                });
            }
        });
        format!("http://127.0.0.1:{port}")
    }

    /// Reads the request completely (headers and body), so the reply never races an unread body.
    fn read_whole_request(stream: &mut std::net::TcpStream) {
        let mut received = Vec::new();
        let mut chunk = [0u8; 1024];
        loop {
            let Ok(count) = stream.read(&mut chunk) else {
                return;
            };
            if count == 0 {
                return;
            }
            received.extend_from_slice(&chunk[..count]);
            let text = String::from_utf8_lossy(&received).into_owned();
            if let Some(end) = text.find("\r\n\r\n") {
                let length = text[..end]
                    .lines()
                    .find_map(|line| {
                        line.to_ascii_lowercase()
                            .strip_prefix("content-length:")
                            .map(|v| v.trim().parse::<usize>().unwrap_or(0))
                    })
                    .unwrap_or(0);
                if received.len() >= end + 4 + length {
                    return;
                }
            }
        }
    }

    fn closed_port_address() -> String {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        drop(listener);
        format!("http://127.0.0.1:{port}")
    }

    #[test]
    fn E08_C1_a_running_server_is_available_and_lists_its_models() {
        let address = fake_server(
            "200 OK",
            r#"{"models":[{"name":"llama3.2:3b"},{"name":"qwen2.5:7b"}]}"#,
            Duration::ZERO,
        );
        let result = status(&address, false);
        assert!(result.available);
        assert_eq!(result.models, vec!["llama3.2:3b", "qwen2.5:7b"]);
        assert_eq!(result.detail, None);
    }

    #[test]
    fn E08_C2_a_missing_server_is_reported_as_not_available_without_failing() {
        let result = status(&closed_port_address(), false);
        assert!(!result.available);
        assert!(result.models.is_empty());
        assert_eq!(
            result.detail.as_deref(),
            Some("Ollama is not running at this address.")
        );
    }

    #[test]
    fn E08_C3_a_slow_server_ends_after_the_time_limit_with_a_failure_value() {
        let address = fake_server("200 OK", "{}", Duration::from_secs(3));
        let started = std::time::Instant::now();
        let result = status_with(&address, false, Duration::from_millis(300));
        assert!(!result.available);
        assert!(started.elapsed() < Duration::from_secs(2));

        let address = fake_server("200 OK", "{}", Duration::from_secs(3));
        let answer = ask_with(
            &address,
            false,
            false,
            "m",
            "hi",
            &[],
            Duration::from_millis(300),
        );
        assert_eq!(answer.text, None);
        assert_eq!(
            answer.error.as_deref(),
            Some("Ollama did not answer in time.")
        );
    }

    #[test]
    fn E08_C3_a_broken_answer_is_a_failure_value() {
        let address = fake_server("500 Internal Server Error", "boom", Duration::ZERO);
        assert!(!status(&address, false).available);
        let address = fake_server("200 OK", "not json", Duration::ZERO);
        assert_eq!(ask(&address, false, false, "m", "hi", &[]).text, None);
    }

    #[test]
    fn E08_C1_an_answer_comes_back_as_text() {
        let address = fake_server(
            "200 OK",
            r#"{"response":"[\"Dana\"]","done":true}"#,
            Duration::ZERO,
        );
        let answer = ask(&address, false, false, "llama3.2:3b", "find names", &[]);
        assert_eq!(answer.text.as_deref(), Some("[\"Dana\"]"));
        assert_eq!(answer.error, None);
    }

    #[test]
    fn E08_C4_only_loopback_addresses_are_accepted_without_confirmation() {
        for ok in [
            "http://127.0.0.1:11434",
            "http://localhost:11434/",
            "http://[::1]:11434",
        ] {
            assert!(validate_base_url(ok, false).is_ok(), "{ok}");
        }
        for refused in ["http://192.168.1.20:11434", "https://ollama.example.com"] {
            assert!(validate_base_url(refused, false).is_err(), "{refused}");
            assert!(validate_base_url(refused, true).is_ok(), "{refused}");
        }
        assert!(validate_base_url("ftp://127.0.0.1", true).is_err());
        assert!(validate_base_url("nonsense", true).is_err());
    }

    #[test]
    fn E08_C4_a_refused_address_never_sends_a_request() {
        let result = status("http://192.0.2.1:11434", false);
        assert!(!result.available);
        assert!(
            result
                .detail
                .unwrap()
                .contains("Only an address on this computer")
        );
        let answer = ask(
            "http://192.0.2.1:11434",
            false,
            false,
            "m",
            "secret text",
            &[],
        );
        assert_eq!(answer.text, None);
    }

    #[test]
    #[allow(non_snake_case)]
    fn E14_C16_a_cloud_model_is_known_by_its_name_or_by_a_remote_host() {
        for name in ["gemma4:31b-cloud", "kimi-k3:cloud", "Qwen:CLOUD"] {
            assert!(is_cloud_model(name), "{name}");
        }
        for name in ["gemma4:e2b", "llama3.2:3b", "cloudy:7b", "mycloud"] {
            assert!(!is_cloud_model(name), "{name}");
        }
        let body = r#"{"models":[{"name":"a:cloud"},{"name":"plain","remote_host":"https://ollama.com"},{"name":"local:7b","remote_host":""},{"name":"b:7b"}]}"#;
        assert_eq!(parse_cloud_models(body), ["a:cloud", "plain"]);
    }

    #[test]
    #[allow(non_snake_case)]
    fn E14_C17_the_status_lists_which_models_are_cloud_models() {
        let address = fake_server(
            "200 OK",
            r#"{"models":[{"name":"gemma4:e2b"},{"name":"gemma4:31b-cloud"}]}"#,
            Duration::ZERO,
        );
        let result = status(&address, false);
        assert_eq!(result.models, ["gemma4:e2b", "gemma4:31b-cloud"]);
        assert_eq!(result.cloud_models, ["gemma4:31b-cloud"]);
    }

    #[test]
    #[allow(non_snake_case)]
    fn E14_C21_a_cloud_model_that_is_not_allowed_is_never_contacted() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        listener.set_nonblocking(true).unwrap();
        let address = format!("http://127.0.0.1:{}", listener.local_addr().unwrap().port());

        let answer = ask(
            &address,
            false,
            false,
            "gemma4:31b-cloud",
            "private text",
            &[],
        );
        assert_eq!(answer.text, None);
        assert!(answer.error.unwrap().contains("Ollama's servers"));
        let cancel = AtomicBool::new(false);
        let result = stream_chat(
            &address,
            false,
            false,
            "kimi-k3:cloud",
            &[],
            &cancel,
            &mut |_| {},
        );
        assert!(
            matches!(result, Err(ProviderError::Network(reason)) if reason.contains("Ollama's servers"))
        );
        // the server never saw a connection
        assert!(listener.accept().is_err());
    }

    #[test]
    #[allow(non_snake_case)]
    fn E14_C21_a_model_that_is_remote_under_a_plain_name_is_refused_too() {
        let address = fake_server(
            "200 OK",
            r#"{"models":[{"name":"plain","remote_host":"https://ollama.com"}]}"#,
            Duration::ZERO,
        );
        let answer = ask(&address, false, false, "plain", "private text", &[]);
        assert_eq!(answer.text, None);
        assert!(answer.error.unwrap().contains("Ollama's servers"));
    }

    #[test]
    #[allow(non_snake_case)]
    fn E14_C19_an_allowed_cloud_model_is_used() {
        let address = fake_server("200 OK", r#"{"response":"ok"}"#, Duration::ZERO);
        let answer = ask(&address, false, true, "gemma4:31b-cloud", "hi", &[]);
        assert_eq!(answer.text.as_deref(), Some("ok"));
    }

    #[test]
    fn E08_C5_the_web_view_has_no_network_permission_so_requests_go_through_the_core() {
        let capability = include_str!("../capabilities/default.json");
        assert!(
            !capability.contains("http"),
            "the web view must not be given network access"
        );
    }

    fn conversation() -> Vec<RequestMessage> {
        vec![RequestMessage {
            role: "user".to_owned(),
            content: "hello".to_owned(),
            ..Default::default()
        }]
    }

    #[test]
    fn E08_C17_a_local_chat_streams_the_answer_of_the_local_model() {
        let body = concat!(
            "{\"message\":{\"role\":\"assistant\",\"content\":\"Hel\"},\"done\":false}\n",
            "{\"message\":{\"role\":\"assistant\",\"content\":\"lo\"},\"done\":false}\n",
            "{\"message\":{\"role\":\"assistant\",\"content\":\"\"},\"done\":true}\n",
        );
        let address = fake_server("200 OK", body, Duration::ZERO);
        let mut events = Vec::new();
        stream_chat(
            &address,
            false,
            false,
            "llama3.2:3b",
            &conversation(),
            &AtomicBool::new(false),
            &mut |event| events.push(event),
        )
        .unwrap();
        assert_eq!(
            events,
            vec![
                NormalizedEvent::TextDelta {
                    text: "Hel".to_owned()
                },
                NormalizedEvent::TextDelta {
                    text: "lo".to_owned()
                },
                NormalizedEvent::Done,
            ]
        );
    }

    #[test]
    fn E08_C19_a_missing_server_is_an_error_to_show_and_never_a_reason_to_go_elsewhere() {
        let result = stream_chat(
            &closed_port_address(),
            false,
            false,
            "llama3.2:3b",
            &conversation(),
            &AtomicBool::new(false),
            &mut |_| {},
        );
        assert_eq!(
            result,
            Err(ProviderError::Network(
                "Ollama is not running at this address.".to_owned()
            ))
        );
    }

    #[test]
    fn E08_C17_a_refused_address_is_not_contacted_for_a_local_chat_either() {
        let result = stream_chat(
            "http://192.0.2.1:11434",
            false,
            false,
            "m",
            &conversation(),
            &AtomicBool::new(false),
            &mut |_| {},
        );
        assert!(matches!(result, Err(ProviderError::Network(_))));
    }

    #[test]
    fn E08_C17_stopping_ends_the_stream_without_done() {
        let body = "{\"message\":{\"content\":\"a\"},\"done\":false}\n";
        let address = fake_server("200 OK", body, Duration::ZERO);
        let mut events = Vec::new();
        stream_chat(
            &address,
            false,
            false,
            "m",
            &conversation(),
            &AtomicBool::new(true),
            &mut |event| events.push(event),
        )
        .unwrap();
        assert!(events.is_empty());
    }

    #[test]
    fn a_chat_line_gives_its_text_and_whether_it_ends_the_answer() {
        assert_eq!(
            parse_chat_line(r#"{"message":{"content":"x"},"done":false}"#),
            Some(("x".to_owned(), false))
        );
        assert_eq!(
            parse_chat_line(r#"{"done":true}"#),
            Some((String::new(), true))
        );
        assert_eq!(parse_chat_line("garbage"), None);
    }

    #[test]
    fn parses_models_and_answers_leniently() {
        assert!(parse_models("{}").is_empty());
        assert!(parse_models("garbage").is_empty());
        assert_eq!(parse_answer(r#"{"response":"ok"}"#).as_deref(), Some("ok"));
        assert_eq!(parse_answer(r#"{"x":1}"#), None);
    }
}
