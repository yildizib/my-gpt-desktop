//! A one-shot HTTP listener for the OAuth redirect. It binds 127.0.0.1 only, on a random port, and
//! is closed as soon as one callback has been handled.

use std::io::{Read, Write};
use std::net::{Ipv4Addr, TcpListener, TcpStream};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

use super::OAuthError;

const CALLBACK_PATH: &str = "/auth/callback";

#[derive(Debug, PartialEq, Eq)]
pub struct CallbackResult {
    pub code: String,
    /// The issued client id (present on a new registration).
    pub client_id: Option<String>,
}

pub struct CallbackServer {
    listener: TcpListener,
    port: u16,
}

impl CallbackServer {
    /// Starts listening on 127.0.0.1 on a port chosen by the operating system.
    pub fn start() -> std::io::Result<Self> {
        let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0))?;
        listener.set_nonblocking(true)?;
        let port = listener.local_addr()?.port();
        Ok(Self { listener, port })
    }

    pub fn redirect_uri(&self) -> String {
        format!("http://127.0.0.1:{}{CALLBACK_PATH}", self.port)
    }

    /// Waits for the callback of this attempt. Consumes the server, so the port is closed afterwards.
    pub fn wait(
        self,
        expected_state: &str,
        cancel: &AtomicBool,
        timeout: Duration,
    ) -> Result<CallbackResult, OAuthError> {
        let started = Instant::now();
        loop {
            if cancel.load(Ordering::Relaxed) || started.elapsed() > timeout {
                return Err(OAuthError::Cancelled);
            }
            match self.listener.accept() {
                Ok((stream, _)) => {
                    if let Some(outcome) = handle(stream, expected_state) {
                        return outcome;
                    }
                }
                Err(error) if error.kind() == std::io::ErrorKind::WouldBlock => {
                    std::thread::sleep(Duration::from_millis(50));
                }
                Err(error) => return Err(OAuthError::Network(error.kind().to_string())),
            }
        }
    }
}

/// Handles one connection. `None` means it was not the callback (for example a favicon request).
fn handle(
    mut stream: TcpStream,
    expected_state: &str,
) -> Option<Result<CallbackResult, OAuthError>> {
    let _ = stream.set_nonblocking(false);
    let _ = stream.set_read_timeout(Some(Duration::from_secs(2)));
    let raw = read_request_head(&mut stream)?;
    let request = String::from_utf8_lossy(&raw);
    let target = request
        .lines()
        .next()?
        .strip_prefix("GET ")?
        .split(' ')
        .next()?;
    let (path, query) = target.split_once('?').unwrap_or((target, ""));
    if path != CALLBACK_PATH {
        respond(&mut stream, 404, "Not found");
        return None;
    }

    let parameters: Vec<(String, String)> = url::form_urlencoded::parse(query.as_bytes())
        .into_owned()
        .collect();
    let find = |name: &str| {
        parameters
            .iter()
            .find(|(key, _)| key == name)
            .map(|(_, value)| value.clone())
    };

    if find("state").as_deref() != Some(expected_state) {
        respond(
            &mut stream,
            400,
            "This sign-in response was rejected. Close this tab and try again.",
        );
        return Some(Err(OAuthError::StateMismatch));
    }
    if let Some(error) = find("error") {
        respond(
            &mut stream,
            200,
            "Sign-in was not completed. You can close this tab.",
        );
        return Some(Err(OAuthError::Denied(error)));
    }
    let Some(code) = find("code") else {
        respond(&mut stream, 400, "The sign-in response had no code.");
        return Some(Err(OAuthError::Invalid("the callback had no code".into())));
    };
    respond(
        &mut stream,
        200,
        "Signed in. You can close this tab and return to the app.",
    );
    Some(Ok(CallbackResult {
        code,
        client_id: find("client_id"),
    }))
}

/// Reads until the end of the request headers (a request can arrive in several pieces).
fn read_request_head(stream: &mut TcpStream) -> Option<Vec<u8>> {
    const LIMIT: usize = 8192;
    let mut head = Vec::new();
    let mut chunk = [0_u8; 1024];
    while !head.windows(4).any(|window| window == b"\r\n\r\n") && head.len() < LIMIT {
        let length = stream.read(&mut chunk).ok().filter(|length| *length > 0)?;
        head.extend_from_slice(&chunk[..length]);
    }
    Some(head)
}

fn respond(stream: &mut TcpStream, status: u16, message: &str) {
    let reason = if status == 200 { "OK" } else { "Error" };
    let body = format!(
        "<!doctype html><meta charset=utf-8><title>my-gpt-desktop</title><p style=\"font:16px system-ui;margin:3em\">{message}</p>"
    );
    let _ = write!(
        stream,
        "HTTP/1.1 {status} {reason}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
        body.len()
    );
    // Close politely: unread request bytes would otherwise turn the close into a reset that can
    // swallow the answer.
    let _ = stream.flush();
    let _ = stream.shutdown(std::net::Shutdown::Write);
    let _ = stream.set_read_timeout(Some(Duration::from_millis(200)));
    let mut sink = [0_u8; 1024];
    while matches!(stream.read(&mut sink), Ok(length) if length > 0) {}
}

#[cfg(test)]
#[allow(non_snake_case)]
mod tests {
    use std::io::Read;

    use super::*;

    fn request(port: u16, target: &str) -> String {
        let mut stream = TcpStream::connect((Ipv4Addr::LOCALHOST, port)).unwrap();
        write!(stream, "GET {target} HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n").unwrap();
        let mut response = String::new();
        stream.read_to_string(&mut response).unwrap();
        response
    }

    fn wait_in_background(
        server: CallbackServer,
        state: &'static str,
    ) -> std::thread::JoinHandle<Result<CallbackResult, OAuthError>> {
        std::thread::spawn(move || {
            server.wait(state, &AtomicBool::new(false), Duration::from_secs(10))
        })
    }

    #[test]
    fn E04_C8_the_callback_listens_on_loopback_only_on_a_random_port() {
        let first = CallbackServer::start().unwrap();
        let second = CallbackServer::start().unwrap();

        assert!(first.listener.local_addr().unwrap().ip().is_loopback());
        assert_eq!(
            first.listener.local_addr().unwrap().ip().to_string(),
            "127.0.0.1"
        );
        assert_ne!(first.port, 0);
        assert_ne!(first.port, second.port);
        assert_eq!(
            first.redirect_uri(),
            format!("http://127.0.0.1:{}/auth/callback", first.port)
        );
    }

    #[test]
    fn E04_C8_the_listener_stops_after_one_callback() {
        let server = CallbackServer::start().unwrap();
        let port = server.port;
        let waiting = wait_in_background(server, "s1");

        let response = request(port, "/auth/callback?code=abc&state=s1&client_id=oaiapp_1");
        let result = waiting.join().unwrap();

        assert!(response.starts_with("HTTP/1.1 200"));
        assert_eq!(
            result,
            Ok(CallbackResult {
                code: "abc".into(),
                client_id: Some("oaiapp_1".into())
            })
        );
        assert!(TcpStream::connect((Ipv4Addr::LOCALHOST, port)).is_err());
    }

    #[test]
    fn E04_C9_a_callback_with_the_wrong_state_is_rejected_and_yields_no_code() {
        let server = CallbackServer::start().unwrap();
        let port = server.port;
        let waiting = wait_in_background(server, "expected");

        let response = request(port, "/auth/callback?code=stolen&state=forged");
        let result = waiting.join().unwrap();

        assert!(response.starts_with("HTTP/1.1 400"));
        assert_eq!(result, Err(OAuthError::StateMismatch));
    }

    #[test]
    fn E04_C9_a_callback_without_a_state_is_rejected() {
        let server = CallbackServer::start().unwrap();
        let port = server.port;
        let waiting = wait_in_background(server, "expected");

        request(port, "/auth/callback?code=abc");

        assert_eq!(waiting.join().unwrap(), Err(OAuthError::StateMismatch));
    }

    #[test]
    fn an_unrelated_request_is_ignored_and_the_server_keeps_waiting() {
        let server = CallbackServer::start().unwrap();
        let port = server.port;
        let waiting = wait_in_background(server, "s1");

        assert!(request(port, "/favicon.ico").starts_with("HTTP/1.1 404"));
        request(port, "/auth/callback?code=abc&state=s1");

        assert_eq!(waiting.join().unwrap().unwrap().code, "abc");
    }

    #[test]
    fn a_denied_sign_in_is_reported_without_a_code() {
        let server = CallbackServer::start().unwrap();
        let port = server.port;
        let waiting = wait_in_background(server, "s1");

        request(port, "/auth/callback?error=access_denied&state=s1");

        assert_eq!(
            waiting.join().unwrap(),
            Err(OAuthError::Denied("access_denied".into()))
        );
    }

    #[test]
    fn cancelling_stops_the_wait() {
        let server = CallbackServer::start().unwrap();
        let cancel = AtomicBool::new(true);

        let result = server.wait("s1", &cancel, Duration::from_secs(10));

        assert_eq!(result, Err(OAuthError::Cancelled));
    }
}
