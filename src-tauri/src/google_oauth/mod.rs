//! Sign in with a Google account for the Gemini API (see docs/architecture/adr/0005).
//!
//! The user brings their own Google Cloud "Desktop" OAuth client. The flow is the standard
//! authorization code with PKCE on a loopback redirect. Client and tokens stay in the Keychain.

use std::sync::Mutex;
use std::sync::atomic::AtomicBool;
use std::time::Duration;

use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::oauth::{CallbackServer, HttpClient, OAuthError, Pkce, random_token};
use crate::secrets::SecretStore;

const AUTHORIZE_URL: &str = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL: &str = "https://oauth2.googleapis.com/token";
const REVOKE_URL: &str = "https://oauth2.googleapis.com/revoke";
const SCOPES: &str = "openid email https://www.googleapis.com/auth/generative-language.retriever https://www.googleapis.com/auth/cloud-platform";
const CLIENT_ACCOUNT: &str = "google-oauth-client";
const SESSION_ACCOUNT: &str = "google-oauth-session";
const REFRESH_MARGIN_SECONDS: i64 = 300;

static REFRESH_LOCK: Mutex<()> = Mutex::new(());

/// The user's own OAuth client. `Debug` hides the secret.
#[derive(Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ClientConfig {
    pub client_id: String,
    pub client_secret: String,
}

impl std::fmt::Debug for ClientConfig {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(formatter, "ClientConfig({}, <hidden>)", self.client_id)
    }
}

/// Tokens of a signed-in account. `Debug` hides the token values.
#[derive(Clone, PartialEq, Eq, Serialize, Deserialize)]
struct Session {
    email: Option<String>,
    access_token: String,
    refresh_token: String,
    /// Unix seconds.
    expires_at: i64,
}

impl std::fmt::Debug for Session {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(formatter, "Session({:?}, <hidden>)", self.email)
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GoogleStatus {
    pub client_configured: bool,
    pub signed_in: bool,
    pub email: Option<String>,
}

/// What a request needs: the token and the project that is billed.
#[derive(Clone, PartialEq, Eq)]
pub struct AccessToken {
    pub token: String,
    pub project: Option<String>,
}

impl std::fmt::Debug for AccessToken {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(formatter, "AccessToken(<hidden>, {:?})", self.project)
    }
}

fn keychain(message: String) -> OAuthError {
    OAuthError::Keychain(message)
}

fn load<T: for<'de> Deserialize<'de>>(
    secrets: &dyn SecretStore,
    account: &str,
) -> Result<Option<T>, OAuthError> {
    let Some(text) = secrets.get(account).map_err(keychain)? else {
        return Ok(None);
    };
    serde_json::from_str(&text)
        .map(Some)
        .map_err(|_| OAuthError::Keychain("the saved Google sign-in could not be read".into()))
}

fn save<T: Serialize>(
    secrets: &dyn SecretStore,
    account: &str,
    value: &T,
) -> Result<(), OAuthError> {
    let text = serde_json::to_string(value)
        .map_err(|_| OAuthError::Keychain("the Google sign-in could not be saved".into()))?;
    secrets.set(account, &text).map_err(keychain)
}

pub fn save_client(
    secrets: &dyn SecretStore,
    client_id: &str,
    client_secret: &str,
) -> Result<(), OAuthError> {
    let (client_id, client_secret) = (client_id.trim(), client_secret.trim());
    if !client_id.ends_with(".apps.googleusercontent.com") {
        return Err(OAuthError::Invalid(
            "the client ID should end with .apps.googleusercontent.com".into(),
        ));
    }
    if client_secret.is_empty() {
        return Err(OAuthError::Invalid("the client secret is empty".into()));
    }
    save(
        secrets,
        CLIENT_ACCOUNT,
        &ClientConfig {
            client_id: client_id.to_owned(),
            client_secret: client_secret.to_owned(),
        },
    )
}

/// Removes the client and any sign-in that depended on it.
pub fn remove_client(secrets: &dyn SecretStore) -> Result<(), OAuthError> {
    secrets.delete(SESSION_ACCOUNT).map_err(keychain)?;
    secrets.delete(CLIENT_ACCOUNT).map_err(keychain)
}

pub fn status(secrets: &dyn SecretStore) -> Result<GoogleStatus, OAuthError> {
    let client: Option<ClientConfig> = load(secrets, CLIENT_ACCOUNT)?;
    let session: Option<Session> = load(secrets, SESSION_ACCOUNT)?;
    Ok(GoogleStatus {
        client_configured: client.is_some(),
        signed_in: session.is_some(),
        email: session.and_then(|session| session.email),
    })
}

/// The Google Cloud project number is the first part of the client ID.
fn project_of(client_id: &str) -> Option<String> {
    let number = client_id.split('-').next()?;
    (!number.is_empty() && number.chars().all(|c| c.is_ascii_digit())).then(|| number.to_owned())
}

/// The email of the ID token. The token came straight from the token endpoint over TLS, and the
/// email is only displayed, so the signature is not checked.
fn email_of(id_token: &str) -> Option<String> {
    let payload = id_token.split('.').nth(1)?;
    let bytes = URL_SAFE_NO_PAD.decode(payload).ok()?;
    let claims: Value = serde_json::from_slice(&bytes).ok()?;
    claims["email"].as_str().map(str::to_owned)
}

fn authorization_url(client_id: &str, redirect_uri: &str, pkce: &Pkce, state: &str) -> String {
    let query = url::form_urlencoded::Serializer::new(String::new())
        .extend_pairs([
            ("client_id", client_id),
            ("redirect_uri", redirect_uri),
            ("response_type", "code"),
            ("scope", SCOPES),
            ("state", state),
            ("code_challenge", pkce.challenge.as_str()),
            ("code_challenge_method", "S256"),
            ("access_type", "offline"),
            ("prompt", "consent"),
        ])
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
) -> Result<Option<String>, OAuthError> {
    let client: ClientConfig = load(secrets, CLIENT_ACCOUNT)?
        .ok_or_else(|| OAuthError::Invalid("add your Google client ID and secret first".into()))?;
    let pkce = Pkce::generate();
    let state = random_token(24);

    // The listener must be running before the browser opens.
    let server = CallbackServer::start().map_err(|error| {
        OAuthError::Network(format!("could not start the callback: {}", error.kind()))
    })?;
    let redirect_uri = server.redirect_uri();
    let url = authorization_url(&client.client_id, &redirect_uri, &pkce, &state);
    open_browser(&url).map_err(|_| OAuthError::Network("could not open the browser".into()))?;
    let callback = server.wait(&state, cancel, timeout)?;

    let response = http.post_form(
        TOKEN_URL,
        &[
            ("grant_type", "authorization_code"),
            ("client_id", &client.client_id),
            ("client_secret", &client.client_secret),
            ("code", &callback.code),
            ("code_verifier", &pkce.verifier),
            ("redirect_uri", &redirect_uri),
        ],
    )?;
    let access_token = response["access_token"]
        .as_str()
        .ok_or_else(|| OAuthError::Invalid("the token response has no access token".into()))?;
    let refresh_token = response["refresh_token"].as_str().ok_or_else(|| {
        OAuthError::Invalid("Google did not return a refresh token; try signing in again".into())
    })?;
    let email = response["id_token"].as_str().and_then(email_of);
    save(
        secrets,
        SESSION_ACCOUNT,
        &Session {
            email: email.clone(),
            access_token: access_token.to_owned(),
            refresh_token: refresh_token.to_owned(),
            expires_at: now + response["expires_in"].as_i64().unwrap_or(3600),
        },
    )?;
    Ok(email)
}

/// Revokes the token and removes the session. Returns whether the revocation was confirmed; the
/// local tokens are removed either way. The client stays for the next sign-in.
pub fn sign_out(secrets: &dyn SecretStore, http: &dyn HttpClient) -> Result<bool, OAuthError> {
    let Some(session) = load::<Session>(secrets, SESSION_ACCOUNT)? else {
        return Ok(true);
    };
    let revoked = http
        .post_form(REVOKE_URL, &[("token", &session.refresh_token)])
        .is_ok();
    secrets.delete(SESSION_ACCOUNT).map_err(keychain)?;
    Ok(revoked)
}

/// An access token that is valid now, refreshed first when it is about to expire.
pub fn fresh_access_token(
    secrets: &dyn SecretStore,
    http: &dyn HttpClient,
    now: i64,
) -> Result<AccessToken, OAuthError> {
    let _guard = REFRESH_LOCK
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    let client: ClientConfig = load(secrets, CLIENT_ACCOUNT)?.ok_or(OAuthError::SignInRequired)?;
    let session: Session = load(secrets, SESSION_ACCOUNT)?.ok_or(OAuthError::SignInRequired)?;
    let project = project_of(&client.client_id);
    if now + REFRESH_MARGIN_SECONDS < session.expires_at {
        return Ok(AccessToken {
            token: session.access_token,
            project,
        });
    }

    let response = http.post_form(
        TOKEN_URL,
        &[
            ("grant_type", "refresh_token"),
            ("client_id", &client.client_id),
            ("client_secret", &client.client_secret),
            ("refresh_token", &session.refresh_token),
        ],
    );
    let response = match response {
        Ok(response) => response,
        Err(OAuthError::Rejected {
            status: 400 | 401, ..
        }) => {
            secrets.delete(SESSION_ACCOUNT).map_err(keychain)?;
            return Err(OAuthError::SignInRequired);
        }
        Err(error) => return Err(error),
    };
    let access_token = response["access_token"]
        .as_str()
        .ok_or_else(|| OAuthError::Invalid("the token response has no access token".into()))?;
    let refreshed = Session {
        access_token: access_token.to_owned(),
        // Google keeps the refresh token; a new one is only sent when it changes
        refresh_token: response["refresh_token"]
            .as_str()
            .map_or(session.refresh_token, str::to_owned),
        expires_at: now + response["expires_in"].as_i64().unwrap_or(3600),
        email: session.email,
    };
    save(secrets, SESSION_ACCOUNT, &refreshed)?;
    Ok(AccessToken {
        token: refreshed.access_token,
        project,
    })
}

#[cfg(test)]
#[allow(non_snake_case)]
mod tests {
    use std::io::{Read, Write};
    use std::net::TcpStream;

    use serde_json::json;

    use super::*;
    use crate::oauth::test_support::FakeHttp;
    use crate::secrets::MemorySecrets;

    const CLIENT_ID: &str = "123456789-abc.apps.googleusercontent.com";

    fn configured() -> MemorySecrets {
        let secrets = MemorySecrets::default();
        save_client(&secrets, CLIENT_ID, "secret-1").unwrap();
        secrets
    }

    fn id_token(email: &str) -> String {
        let payload = URL_SAFE_NO_PAD.encode(json!({ "email": email }).to_string());
        format!("header.{payload}.signature")
    }

    fn put_session(secrets: &MemorySecrets, expires_at: i64) {
        save(
            secrets,
            SESSION_ACCOUNT,
            &Session {
                email: Some("me@example.com".into()),
                access_token: "access-old".into(),
                refresh_token: "refresh-1".into(),
                expires_at,
            },
        )
        .unwrap();
    }

    /// Plays the browser: reads the request URL and calls the loopback callback.
    fn browser(state_override: Option<&'static str>) -> impl Fn(&str) -> Result<(), String> {
        move |url| {
            let parsed = url::Url::parse(url).unwrap();
            let query: Vec<(String, String)> = parsed.query_pairs().into_owned().collect();
            let get = |name: &str| query.iter().find(|(k, _)| k == name).unwrap().1.clone();
            let redirect = get("redirect_uri");
            let state = state_override.map_or_else(|| get("state"), str::to_owned);
            std::thread::spawn(move || {
                let port = url::Url::parse(&redirect).unwrap().port().unwrap();
                let mut stream = TcpStream::connect(("127.0.0.1", port)).unwrap();
                write!(
                    stream,
                    "GET /auth/callback?code=the-code&state={state} HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n"
                )
                .unwrap();
                let mut sink = String::new();
                let _ = stream.read_to_string(&mut sink);
            });
            Ok(())
        }
    }

    fn run_sign_in(
        secrets: &MemorySecrets,
        http: &FakeHttp,
        state_override: Option<&'static str>,
    ) -> Result<Option<String>, OAuthError> {
        sign_in(
            secrets,
            http,
            &browser(state_override),
            &AtomicBool::new(false),
            Duration::from_secs(10),
            5_000,
        )
    }

    #[test]
    fn E04_C26_the_authorization_request_uses_pkce_offline_access_and_the_users_own_client() {
        let pkce = Pkce::generate();
        let url = authorization_url(
            CLIENT_ID,
            "http://127.0.0.1:5000/auth/callback",
            &pkce,
            "st",
        );
        let parsed = url::Url::parse(&url).unwrap();
        let query: Vec<(String, String)> = parsed.query_pairs().into_owned().collect();
        let get = |name: &str| query.iter().find(|(k, _)| k == name).unwrap().1.clone();

        assert!(url.starts_with("https://accounts.google.com/o/oauth2/v2/auth?"));
        assert_eq!(get("client_id"), CLIENT_ID);
        assert_eq!(get("code_challenge_method"), "S256");
        assert_eq!(get("code_challenge"), pkce.challenge);
        assert_eq!(get("access_type"), "offline");
        assert!(get("scope").contains("generative-language.retriever"));
        assert!(!url.contains(&pkce.verifier));
    }

    #[test]
    fn E04_C26_a_sign_in_stores_the_session_and_sends_the_secret_only_to_the_token_endpoint() {
        let secrets = configured();
        let http = FakeHttp::answering(vec![Ok(json!({
            "access_token": "access-1", "refresh_token": "refresh-1", "expires_in": 3600,
            "id_token": id_token("me@example.com"),
        }))]);

        let email = run_sign_in(&secrets, &http, None).unwrap();

        assert_eq!(email.as_deref(), Some("me@example.com"));
        let status = status(&secrets).unwrap();
        assert!(status.signed_in && status.client_configured);
        let requests = http.requests.lock().unwrap();
        assert_eq!(requests[0].0, "https://oauth2.googleapis.com/token");
        assert!(requests[0].1.contains(&("code".into(), "the-code".into())));
        assert!(
            requests[0]
                .1
                .contains(&("client_secret".into(), "secret-1".into()))
        );
    }

    #[test]
    fn E04_C26_a_forged_callback_never_reaches_the_code_exchange() {
        let secrets = configured();
        let http = FakeHttp::answering(vec![]);

        let result = run_sign_in(&secrets, &http, Some("forged"));

        assert_eq!(result, Err(OAuthError::StateMismatch));
        assert!(http.requests.lock().unwrap().is_empty());
        assert!(!status(&secrets).unwrap().signed_in);
    }

    #[test]
    fn a_sign_in_without_a_client_asks_for_one() {
        let secrets = MemorySecrets::default();

        let result = run_sign_in(&secrets, &FakeHttp::answering(vec![]), None);

        assert!(
            matches!(result, Err(OAuthError::Invalid(message)) if message.contains("client ID"))
        );
    }

    #[test]
    fn a_client_id_of_the_wrong_shape_is_rejected_and_nothing_is_saved() {
        let secrets = MemorySecrets::default();

        assert!(save_client(&secrets, "not-a-client", "x").is_err());
        assert!(save_client(&secrets, CLIENT_ID, "  ").is_err());
        assert!(!status(&secrets).unwrap().client_configured);
    }

    #[test]
    fn E04_C27_a_valid_token_is_used_as_is_with_the_project_of_the_client() {
        let secrets = configured();
        put_session(&secrets, 9_000);
        let http = FakeHttp::answering(vec![]);

        let access = fresh_access_token(&secrets, &http, 1_000).unwrap();

        assert_eq!(access.token, "access-old");
        assert_eq!(access.project.as_deref(), Some("123456789"));
        assert!(http.requests.lock().unwrap().is_empty());
    }

    #[test]
    fn E04_C27_an_expired_token_is_refreshed_and_keeps_the_refresh_token() {
        let secrets = configured();
        put_session(&secrets, 1_000);
        let http = FakeHttp::answering(vec![Ok(
            json!({ "access_token": "access-new", "expires_in": 3600 }),
        )]);

        let access = fresh_access_token(&secrets, &http, 2_000).unwrap();

        assert_eq!(access.token, "access-new");
        let saved: Session = load(&secrets, SESSION_ACCOUNT).unwrap().unwrap();
        assert_eq!(saved.refresh_token, "refresh-1");
        assert_eq!(saved.expires_at, 2_000 + 3600);
    }

    #[test]
    fn E04_C27_a_refresh_that_google_rejects_removes_the_session_and_asks_to_sign_in_again() {
        let secrets = configured();
        put_session(&secrets, 1_000);
        let http = FakeHttp::answering(vec![Err(OAuthError::Rejected {
            status: 400,
            detail: "invalid_grant".into(),
        })]);

        let result = fresh_access_token(&secrets, &http, 2_000);

        assert_eq!(result.unwrap_err(), OAuthError::SignInRequired);
        assert!(!status(&secrets).unwrap().signed_in);
        assert!(status(&secrets).unwrap().client_configured);
    }

    #[test]
    fn E04_C28_signing_out_revokes_the_token_and_keeps_the_client() {
        let secrets = configured();
        put_session(&secrets, 9_000);
        let http = FakeHttp::answering(vec![Ok(Value::Null)]);

        let revoked = sign_out(&secrets, &http).unwrap();

        assert!(revoked);
        let status = status(&secrets).unwrap();
        assert!(!status.signed_in && status.client_configured);
        let requests = http.requests.lock().unwrap();
        assert_eq!(requests[0].0, "https://oauth2.googleapis.com/revoke");
        assert!(
            requests[0]
                .1
                .contains(&("token".into(), "refresh-1".into()))
        );
    }

    #[test]
    fn E04_C28_the_session_is_removed_even_when_the_revocation_fails() {
        let secrets = configured();
        put_session(&secrets, 9_000);
        let http = FakeHttp::answering(vec![Err(OAuthError::Network("offline".into()))]);

        assert!(!sign_out(&secrets, &http).unwrap());
        assert!(!status(&secrets).unwrap().signed_in);
    }

    #[test]
    fn removing_the_client_also_removes_the_sign_in() {
        let secrets = configured();
        put_session(&secrets, 9_000);

        remove_client(&secrets).unwrap();

        let status = status(&secrets).unwrap();
        assert!(!status.signed_in && !status.client_configured);
    }
}
