//! Sign in and sign out of a ChatGPT account.

use std::sync::atomic::AtomicBool;
use std::time::Duration;

use serde_json::Value;

use super::callback::CallbackServer;
use super::client::HttpClient;
use super::idtoken::validate_id_token;
use super::pkce::{Pkce, random_token};
use super::session::{
    Registration, Session, clear_session, host_id, load_registration, load_session,
    save_registration, save_session, session_from_response,
};
use super::{
    APP_NAME, AUTHORIZE_URL, DISCOVERY_URL, OAuthError, PLAN_USAGE_SCOPE, RESOURCE, TOKEN_URL,
};
use crate::secrets::SecretStore;

const NEW_REGISTRATION_CLIENT: &str = "dynamic_agent_client";
const SCOPES: &str =
    "openid profile email offline_access resource.invoke chatgpt.tokens.use.direct";

#[derive(Debug, PartialEq, Eq)]
pub struct SignInOutcome {
    pub email: Option<String>,
}

/// The URL to open in the system browser. A first sign-in registers this app as a client; a
/// later one reuses the client that was issued before.
fn authorization_url(
    registration: Option<&Registration>,
    host_id: &str,
    redirect_uri: &str,
    pkce: &Pkce,
    state: &str,
    nonce: &str,
) -> String {
    let mut parameters: Vec<(&str, &str)> = Vec::new();
    match registration {
        Some(known) => {
            parameters.push(("client_id", &known.client_id));
            if let Some(email) = &known.email {
                parameters.push(("login_hint", email));
            }
        }
        None => {
            parameters.push(("client_id", NEW_REGISTRATION_CLIENT));
            parameters.push(("agent_name_hint", APP_NAME));
        }
    }
    parameters.extend([
        ("ext_agent_host_id", host_id),
        ("response_type", "code"),
        ("redirect_uri", redirect_uri),
        ("scope", SCOPES),
        ("resource", RESOURCE),
        ("state", state),
        ("nonce", nonce),
        ("code_challenge_method", "S256"),
        ("code_challenge", &pkce.challenge),
    ]);
    let query = url::form_urlencoded::Serializer::new(String::new())
        .extend_pairs(parameters)
        .finish();
    format!("{AUTHORIZE_URL}?{query}")
}

/// Runs the whole sign-in. `open_browser` receives the authorization URL.
pub fn sign_in(
    secrets: &dyn SecretStore,
    http: &dyn HttpClient,
    open_browser: &dyn Fn(&str) -> Result<(), String>,
    cancel: &AtomicBool,
    timeout: Duration,
    now: i64,
) -> Result<SignInOutcome, OAuthError> {
    let registration = load_registration(secrets)?;
    let host = host_id(secrets)?;
    let pkce = Pkce::generate();
    let state = random_token(24);
    let nonce = random_token(24);

    // The listener must be running before the browser opens.
    let server = CallbackServer::start().map_err(|error| {
        OAuthError::Network(format!("could not start the callback: {}", error.kind()))
    })?;
    let redirect_uri = server.redirect_uri();
    let url = authorization_url(
        registration.as_ref(),
        &host,
        &redirect_uri,
        &pkce,
        &state,
        &nonce,
    );
    open_browser(&url).map_err(|_| OAuthError::Network("could not open the browser".into()))?;
    let callback = server.wait(&state, cancel, timeout)?;

    let client_id = match (&registration, callback.client_id) {
        (Some(known), Some(returned)) if returned != known.client_id => {
            return Err(OAuthError::Invalid(
                "the callback named a different client".into(),
            ));
        }
        (Some(known), _) => known.client_id.clone(),
        (None, Some(issued)) => issued,
        (None, None) => {
            return Err(OAuthError::Invalid(
                "registration did not return a client id".into(),
            ));
        }
    };

    let response = http.post_form(
        TOKEN_URL,
        &[
            ("grant_type", "authorization_code"),
            ("client_id", &client_id),
            ("code", &callback.code),
            ("code_verifier", &pkce.verifier),
            ("redirect_uri", &redirect_uri),
            ("resource", RESOURCE),
        ],
    )?;

    let id_token = response["id_token"]
        .as_str()
        .ok_or_else(|| OAuthError::Invalid("the token response has no ID token".into()))?;
    let jwks_uri = discovery_field(http, "jwks_uri")?;
    let jwks = http.get_json(&jwks_uri, None)?;
    let identity = validate_id_token(id_token, &jwks, &client_id, &nonce)?;

    let session = session_from_response(
        &response,
        &client_id,
        None,
        Some((identity.subject, identity.email.clone())),
        now,
    )?;
    if !session.scopes.iter().any(|scope| scope == PLAN_USAGE_SCOPE) {
        return Err(OAuthError::PlanUsageNotEnabled);
    }

    save_registration(
        secrets,
        &Registration {
            client_id: client_id.clone(),
            email: identity.email.clone(),
        },
    )?;
    save_session(secrets, &session)?;
    Ok(SignInOutcome {
        email: identity.email,
    })
}

fn discovery_field(http: &dyn HttpClient, field: &str) -> Result<String, OAuthError> {
    let discovery: Value = http.get_json(DISCOVERY_URL, None)?;
    discovery[field]
        .as_str()
        .map(str::to_owned)
        .ok_or_else(|| OAuthError::Invalid(format!("the service configuration has no {field}")))
}

/// Revokes the refresh token and removes the tokens from the keychain. Returns whether the
/// revocation was confirmed; the local tokens are removed either way.
pub fn sign_out(secrets: &dyn SecretStore, http: &dyn HttpClient) -> Result<bool, OAuthError> {
    let Some(session) = load_session(secrets)? else {
        return Ok(true);
    };
    let revoked = revoke(http, &session).is_ok();
    clear_session(secrets)?;
    Ok(revoked)
}

fn revoke(http: &dyn HttpClient, session: &Session) -> Result<(), OAuthError> {
    let endpoint = discovery_field(http, "revocation_endpoint")?;
    http.post_form(
        &endpoint,
        &[
            ("token", &session.refresh_token),
            ("token_type_hint", "refresh_token"),
            ("client_id", &session.client_id),
        ],
    )?;
    Ok(())
}

#[cfg(test)]
#[allow(non_snake_case)]
mod tests {
    use std::io::{Read, Write};
    use std::net::TcpStream;

    use serde_json::json;

    use super::super::idtoken::test_support::{claims, jwks, sign};
    use super::super::session::test_support::{FakeHttp, session};
    use super::*;
    use crate::secrets::MemorySecrets;

    fn query_of(url: &str) -> Vec<(String, String)> {
        let parsed = url::Url::parse(url).unwrap();
        parsed.query_pairs().into_owned().collect()
    }

    fn value<'a>(query: &'a [(String, String)], name: &str) -> &'a str {
        &query.iter().find(|(key, _)| key == name).unwrap().1
    }

    /// Plays the browser: reads the request URL and calls the loopback callback.
    fn browser_returning(
        client_id: Option<&'static str>,
        state_override: Option<&'static str>,
        nonce_sink: std::sync::Arc<std::sync::Mutex<String>>,
    ) -> impl Fn(&str) -> Result<(), String> {
        move |url| {
            let query = query_of(url);
            *nonce_sink.lock().unwrap() = value(&query, "nonce").to_owned();
            let redirect = value(&query, "redirect_uri").to_owned();
            let state = state_override.unwrap_or(value(&query, "state")).to_owned();
            std::thread::spawn(move || {
                let port = url::Url::parse(&redirect).unwrap().port().unwrap();
                let mut target = format!("/auth/callback?code=the-code&state={state}");
                if let Some(id) = client_id {
                    target.push_str(&format!("&client_id={id}"));
                }
                let mut stream = TcpStream::connect(("127.0.0.1", port)).unwrap();
                write!(stream, "GET {target} HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n").unwrap();
                let mut sink = String::new();
                let _ = stream.read_to_string(&mut sink);
            });
            Ok(())
        }
    }

    fn token_response(nonce: &str, scope: &str) -> Value {
        json!({
            "access_token": "access-1", "refresh_token": "refresh-1", "expires_in": 3600,
            "scope": scope,
            "id_token": sign(&claims("oaiapp_1", nonce, 600)),
        })
    }

    fn run_sign_in(
        secrets: &MemorySecrets,
        scope: &str,
        state_override: Option<&'static str>,
    ) -> (Result<SignInOutcome, OAuthError>, FakeHttp) {
        let nonce = std::sync::Arc::new(std::sync::Mutex::new(String::new()));
        let browser = browser_returning(Some("oaiapp_1"), state_override, nonce.clone());
        // the answers need the nonce, which only exists once the URL is built: answer lazily
        struct LazyHttp<'a> {
            inner: FakeHttp,
            nonce: std::sync::Arc<std::sync::Mutex<String>>,
            scope: &'a str,
        }
        impl HttpClient for LazyHttp<'_> {
            fn post_form(&self, url: &str, form: &[(&str, &str)]) -> Result<Value, OAuthError> {
                self.inner.requests.lock().unwrap().push((
                    url.to_owned(),
                    form.iter()
                        .map(|(k, v)| ((*k).to_owned(), (*v).to_owned()))
                        .collect(),
                ));
                Ok(token_response(&self.nonce.lock().unwrap(), self.scope))
            }
            fn get_json(&self, url: &str, _: Option<&str>) -> Result<Value, OAuthError> {
                self.inner
                    .requests
                    .lock()
                    .unwrap()
                    .push((url.to_owned(), vec![]));
                if url.contains("openid-configuration") {
                    Ok(
                        json!({ "jwks_uri": "https://auth.example/jwks", "revocation_endpoint": "https://auth.example/revoke" }),
                    )
                } else {
                    Ok(jwks())
                }
            }
        }
        let http = LazyHttp {
            inner: FakeHttp::default(),
            nonce,
            scope,
        };
        let result = sign_in(
            secrets,
            &http,
            &browser,
            &AtomicBool::new(false),
            Duration::from_secs(10),
            5_000,
        );
        (result, http.inner)
    }

    #[test]
    fn E04_C10_a_first_sign_in_registers_the_app_and_uses_pkce_on_a_loopback_redirect() {
        let pkce = Pkce::generate();
        let url = authorization_url(
            None,
            "urn:uuid:host",
            "http://127.0.0.1:5000/auth/callback",
            &pkce,
            "st",
            "no",
        );
        let query = query_of(&url);

        assert!(url.starts_with("https://auth.openai.com/api/accounts/authorize?"));
        assert_eq!(value(&query, "client_id"), "dynamic_agent_client");
        assert_eq!(value(&query, "agent_name_hint"), "my-gpt-desktop");
        assert_eq!(value(&query, "ext_agent_host_id"), "urn:uuid:host");
        assert_eq!(value(&query, "code_challenge_method"), "S256");
        assert_eq!(value(&query, "code_challenge"), pkce.challenge);
        assert_eq!(
            value(&query, "redirect_uri"),
            "http://127.0.0.1:5000/auth/callback"
        );
        assert_eq!(value(&query, "resource"), "https://api.openai.com/v1");
        assert_eq!(value(&query, "state"), "st");
        assert_eq!(value(&query, "nonce"), "no");
        assert!(value(&query, "scope").contains("chatgpt.tokens.use.direct"));
        assert!(
            !url.contains(&pkce.verifier),
            "the verifier must never be sent in the URL"
        );
    }

    #[test]
    fn E04_C10_a_returning_sign_in_reuses_the_issued_client_and_omits_the_registration_hint() {
        let known = Registration {
            client_id: "oaiapp_1".into(),
            email: Some("me@example.com".into()),
        };
        let url = authorization_url(
            Some(&known),
            "urn:uuid:host",
            "http://127.0.0.1:5000/auth/callback",
            &Pkce::generate(),
            "s",
            "n",
        );
        let query = query_of(&url);

        assert_eq!(value(&query, "client_id"), "oaiapp_1");
        assert_eq!(value(&query, "login_hint"), "me@example.com");
        assert!(query.iter().all(|(key, _)| key != "agent_name_hint"));
    }

    #[test]
    fn a_sign_in_stores_the_session_and_the_registration_in_the_keychain() {
        let secrets = MemorySecrets::default();

        let (result, http) = run_sign_in(
            &secrets,
            "openid chatgpt.tokens.use.direct offline_access",
            None,
        );

        assert_eq!(
            result,
            Ok(SignInOutcome {
                email: Some("me@example.com".into())
            })
        );
        let saved = load_session(&secrets).unwrap().unwrap();
        assert_eq!(saved.access_token, "access-1");
        assert_eq!(saved.refresh_token, "refresh-1");
        assert_eq!(saved.expires_at, 5_000 + 3600);
        assert_eq!(
            load_registration(&secrets).unwrap().unwrap().client_id,
            "oaiapp_1"
        );
        let requests = http.requests.lock().unwrap();
        let exchange = &requests[0].1;
        assert!(exchange.contains(&("grant_type".into(), "authorization_code".into())));
        assert!(exchange.contains(&("code".into(), "the-code".into())));
        assert!(
            exchange
                .iter()
                .any(|(key, value)| key == "code_verifier" && value.len() >= 43)
        );
    }

    #[test]
    fn E04_C9_a_forged_callback_never_reaches_the_code_exchange() {
        let secrets = MemorySecrets::default();

        let (result, http) = run_sign_in(&secrets, "chatgpt.tokens.use.direct", Some("forged"));

        assert_eq!(result, Err(OAuthError::StateMismatch));
        assert!(http.requests.lock().unwrap().is_empty());
        assert_eq!(load_session(&secrets).unwrap(), None);
    }

    #[test]
    fn a_sign_in_without_the_plan_usage_permission_saves_nothing() {
        let secrets = MemorySecrets::default();

        let (result, _) = run_sign_in(&secrets, "openid email", None);

        assert_eq!(result, Err(OAuthError::PlanUsageNotEnabled));
        assert_eq!(load_session(&secrets).unwrap(), None);
        assert_eq!(load_registration(&secrets).unwrap(), None);
    }

    #[test]
    fn E04_C12_signing_out_revokes_the_refresh_token_and_removes_the_tokens_from_the_keychain() {
        let secrets = MemorySecrets::default();
        save_session(&secrets, &session(9_000)).unwrap();
        save_registration(
            &secrets,
            &Registration {
                client_id: "oaiapp_1".into(),
                email: None,
            },
        )
        .unwrap();
        let http = FakeHttp::answering(vec![
            Ok(json!({ "revocation_endpoint": "https://auth.example/revoke" })),
            Ok(Value::Null),
        ]);

        let revoked = sign_out(&secrets, &http).unwrap();

        assert!(revoked);
        assert_eq!(load_session(&secrets).unwrap(), None);
        assert!(
            load_registration(&secrets).unwrap().is_some(),
            "the issued client is kept for the next sign-in"
        );
        let requests = http.requests.lock().unwrap();
        assert_eq!(requests[1].0, "https://auth.example/revoke");
        assert!(
            requests[1]
                .1
                .contains(&("token".into(), "refresh-old".into()))
        );
    }

    #[test]
    fn E04_C12_the_tokens_are_removed_even_when_the_revocation_cannot_be_confirmed() {
        let secrets = MemorySecrets::default();
        save_session(&secrets, &session(9_000)).unwrap();
        let http = FakeHttp::answering(vec![Err(OAuthError::Network("offline".into()))]);

        let revoked = sign_out(&secrets, &http).unwrap();

        assert!(!revoked);
        assert_eq!(load_session(&secrets).unwrap(), None);
    }
}
