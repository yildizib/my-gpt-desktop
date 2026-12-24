//! A local Ollama server: is it running, which models it has, and one question to it. A missing or
//! slow server is a normal state that comes back as a value, never as a crash. Prompts and answers
//! are never logged.

use std::net::IpAddr;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use url::{Host, Url};

const STATUS_TIMEOUT: Duration = Duration::from_secs(3);
const ASK_TIMEOUT: Duration = Duration::from_secs(120);

/// What the status check found. `available: false` is not an error.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct OllamaStatus {
    pub available: bool,
    pub models: Vec<String>,
    /// A plain-words reason when it is not available.
    pub detail: Option<String>,
}

/// The outcome of a question: the answer, or why there is none.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct OllamaAnswer {
    pub text: Option<String>,
    pub error: Option<String>,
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
}

/// The installed model names from an Ollama `/api/tags` response.
pub fn parse_models(body: &str) -> Vec<String> {
    serde_json::from_str::<Tags>(body)
        .ok()
        .and_then(|tags| tags.models)
        .map(|models| models.into_iter().map(|model| model.name).collect())
        .unwrap_or_default()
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
            detail: None,
        },
        Err(_) => unavailable("Ollama sent an answer that could not be read.".to_owned()),
    }
}

/// Asks one model one question and waits for the whole answer. Never fails: the reason comes back
/// in the value.
pub fn ask(address: &str, allow_remote: bool, model: &str, prompt: &str) -> OllamaAnswer {
    ask_with(address, allow_remote, model, prompt, ASK_TIMEOUT)
}

fn ask_with(
    address: &str,
    allow_remote: bool,
    model: &str,
    prompt: &str,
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
    let body = json!({ "model": model, "prompt": prompt, "stream": false });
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
        std::thread::spawn(move || {
            if let Ok((mut stream, _)) = listener.accept() {
                read_whole_request(&mut stream);
                std::thread::sleep(delay);
                let _ = write!(
                    stream,
                    "HTTP/1.1 {status_line}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                    body.len()
                );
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
        let answer = ask_with(&address, false, "m", "hi", Duration::from_millis(300));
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
        assert_eq!(ask(&address, false, "m", "hi").text, None);
    }

    #[test]
    fn E08_C1_an_answer_comes_back_as_text() {
        let address = fake_server(
            "200 OK",
            r#"{"response":"[\"Dana\"]","done":true}"#,
            Duration::ZERO,
        );
        let answer = ask(&address, false, "llama3.2:3b", "find names");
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
        let answer = ask("http://192.0.2.1:11434", false, "m", "secret text");
        assert_eq!(answer.text, None);
    }

    #[test]
    fn E08_C5_the_web_view_has_no_network_permission_so_requests_go_through_the_core() {
        let capability = include_str!("../capabilities/default.json");
        assert!(
            !capability.contains("http"),
            "the web view must not be given network access"
        );
    }

    #[test]
    fn parses_models_and_answers_leniently() {
        assert!(parse_models("{}").is_empty());
        assert!(parse_models("garbage").is_empty());
        assert_eq!(parse_answer(r#"{"response":"ok"}"#).as_deref(), Some("ok"));
        assert_eq!(parse_answer(r#"{"x":1}"#), None);
    }
}
