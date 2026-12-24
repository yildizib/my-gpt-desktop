//! The signed-in session and the registration, both kept in the macOS Keychain.

use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use serde_json::Value;

use super::client::HttpClient;
use super::{OAuthError, RESOURCE, TOKEN_URL};
use crate::secrets::SecretStore;

const SESSION_ACCOUNT: &str = "openai-oauth-session";
const REGISTRATION_ACCOUNT: &str = "openai-oauth-registration";
const HOST_ACCOUNT: &str = "openai-oauth-host";
/// Refresh this long before the access token expires.
const REFRESH_MARGIN_SECONDS: i64 = 300;

static REFRESH_LOCK: Mutex<()> = Mutex::new(());

/// Tokens of a signed-in account. `Debug` hides the token values.
#[derive(Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Session {
    pub client_id: String,
    pub email: Option<String>,
    pub subject: String,
    pub id_token: String,
    pub access_token: String,
    pub refresh_token: String,
    /// Unix seconds.
    pub expires_at: i64,
    pub scopes: Vec<String>,
}

impl std::fmt::Debug for Session {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter
            .debug_struct("Session")
            .field("client_id", &self.client_id)
            .field("email", &self.email)
            .field("tokens", &"<hidden>")
            .finish()
    }
}

/// What stays after signing out: the issued client, so the next sign-in reuses it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Registration {
    pub client_id: String,
    pub email: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionStatus {
    pub signed_in: bool,
    pub email: Option<String>,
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
        .map_err(|_| OAuthError::Keychain("the saved sign-in could not be read".into()))
}

fn save<T: Serialize>(
    secrets: &dyn SecretStore,
    account: &str,
    value: &T,
) -> Result<(), OAuthError> {
    let text = serde_json::to_string(value)
        .map_err(|_| OAuthError::Keychain("the sign-in could not be saved".into()))?;
    secrets.set(account, &text).map_err(keychain)
}

pub fn load_session(secrets: &dyn SecretStore) -> Result<Option<Session>, OAuthError> {
    load(secrets, SESSION_ACCOUNT)
}

pub fn save_session(secrets: &dyn SecretStore, session: &Session) -> Result<(), OAuthError> {
    save(secrets, SESSION_ACCOUNT, session)
}

pub fn clear_session(secrets: &dyn SecretStore) -> Result<(), OAuthError> {
    secrets.delete(SESSION_ACCOUNT).map_err(keychain)
}

pub fn load_registration(secrets: &dyn SecretStore) -> Result<Option<Registration>, OAuthError> {
    load(secrets, REGISTRATION_ACCOUNT)
}

pub fn save_registration(
    secrets: &dyn SecretStore,
    registration: &Registration,
) -> Result<(), OAuthError> {
    save(secrets, REGISTRATION_ACCOUNT, registration)
}

/// A stable, opaque id of this installation; created on first use.
pub fn host_id(secrets: &dyn SecretStore) -> Result<String, OAuthError> {
    if let Some(existing) = secrets.get(HOST_ACCOUNT).map_err(keychain)? {
        return Ok(existing);
    }
    let created = format!("urn:uuid:{}", uuid::Uuid::new_v4());
    secrets.set(HOST_ACCOUNT, &created).map_err(keychain)?;
    Ok(created)
}

pub fn status(secrets: &dyn SecretStore) -> Result<SessionStatus, OAuthError> {
    let session = load_session(secrets)?;
    Ok(SessionStatus {
        signed_in: session.is_some(),
        email: session.and_then(|session| session.email),
    })
}

/// Builds a session from a token response, keeping `previous` values the response leaves out
/// (a refresh answer may omit the ID token).
pub fn session_from_response(
    response: &Value,
    client_id: &str,
    previous: Option<&Session>,
    identity: Option<(String, Option<String>)>,
    now: i64,
) -> Result<Session, OAuthError> {
    let text = |name: &str| response[name].as_str().map(str::to_owned);
    let invalid = |name: &str| OAuthError::Invalid(format!("the token response has no {name}"));

    let access_token = text("access_token").ok_or_else(|| invalid("access token"))?;
    let refresh_token = text("refresh_token")
        .or_else(|| previous.map(|session| session.refresh_token.clone()))
        .ok_or_else(|| invalid("refresh token"))?;
    let id_token = text("id_token")
        .or_else(|| previous.map(|session| session.id_token.clone()))
        .unwrap_or_default();
    let (subject, email) = match (identity, previous) {
        (Some(identity), _) => identity,
        (None, Some(session)) => (session.subject.clone(), session.email.clone()),
        (None, None) => return Err(invalid("verified identity")),
    };
    let scopes = text("scope")
        .map(|scope| scope.split_whitespace().map(str::to_owned).collect())
        .or_else(|| previous.map(|session| session.scopes.clone()))
        .unwrap_or_default();
    Ok(Session {
        client_id: client_id.to_owned(),
        email,
        subject,
        id_token,
        access_token,
        refresh_token,
        expires_at: now + response["expires_in"].as_i64().unwrap_or(3600),
        scopes,
    })
}

/// An access token that is valid now: refreshed first when it is about to expire.
/// Refreshes are serialized because the refresh token rotates on every use.
pub fn fresh_access_token(
    secrets: &dyn SecretStore,
    http: &dyn HttpClient,
    now: i64,
) -> Result<String, OAuthError> {
    let _guard = REFRESH_LOCK
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    let session = load_session(secrets)?.ok_or(OAuthError::SignInRequired)?;
    if now + REFRESH_MARGIN_SECONDS < session.expires_at {
        return Ok(session.access_token);
    }

    let response = http.post_form(
        TOKEN_URL,
        &[
            ("grant_type", "refresh_token"),
            ("client_id", &session.client_id),
            ("refresh_token", &session.refresh_token),
            ("resource", RESOURCE),
        ],
    );
    let response = match response {
        Ok(response) => response,
        Err(OAuthError::Rejected {
            status: 400 | 401, ..
        }) => {
            clear_session(secrets)?;
            return Err(OAuthError::SignInRequired);
        }
        Err(error) => return Err(error),
    };
    let refreshed =
        session_from_response(&response, &session.client_id, Some(&session), None, now)?;
    save_session(secrets, &refreshed)?;
    Ok(refreshed.access_token)
}

#[cfg(test)]
pub(crate) mod test_support {
    use serde_json::Value;

    use super::*;

    pub fn session(expires_at: i64) -> Session {
        Session {
            client_id: "oaiapp_1".into(),
            email: Some("me@example.com".into()),
            subject: "user-1".into(),
            id_token: "id-old".into(),
            access_token: "access-old".into(),
            refresh_token: "refresh-old".into(),
            expires_at,
            scopes: vec!["chatgpt.tokens.use.direct".into()],
        }
    }

    /// Answers `post_form` / `get_json` from a queue and records the requests.
    pub type RecordedRequest = (String, Vec<(String, String)>);

    #[derive(Default)]
    pub struct FakeHttp {
        pub answers: Mutex<Vec<Result<Value, OAuthError>>>,
        pub requests: Mutex<Vec<RecordedRequest>>,
    }

    impl FakeHttp {
        pub fn answering(answers: Vec<Result<Value, OAuthError>>) -> Self {
            Self {
                answers: Mutex::new(answers.into_iter().rev().collect()),
                requests: Mutex::default(),
            }
        }

        fn next(&self, url: &str, form: &[(&str, &str)]) -> Result<Value, OAuthError> {
            self.requests.lock().unwrap().push((
                url.to_owned(),
                form.iter()
                    .map(|(k, v)| ((*k).to_owned(), (*v).to_owned()))
                    .collect(),
            ));
            self.answers
                .lock()
                .unwrap()
                .pop()
                .expect("an answer was queued")
        }
    }

    impl HttpClient for FakeHttp {
        fn post_form(&self, url: &str, form: &[(&str, &str)]) -> Result<Value, OAuthError> {
            self.next(url, form)
        }
        fn get_json(&self, url: &str, _bearer: Option<&str>) -> Result<Value, OAuthError> {
            self.next(url, &[])
        }
    }
}

#[cfg(test)]
#[allow(non_snake_case)]
mod tests {
    use serde_json::json;

    use super::test_support::{FakeHttp, session};
    use super::*;
    use crate::secrets::MemorySecrets;

    #[test]
    fn E04_C11_an_expired_access_token_is_refreshed_before_use_and_the_new_tokens_are_saved() {
        let secrets = MemorySecrets::default();
        save_session(&secrets, &session(1_000)).unwrap();
        let http = FakeHttp::answering(vec![Ok(json!({
            "access_token": "access-new", "refresh_token": "refresh-new",
            "expires_in": 3600, "scope": "openid chatgpt.tokens.use.direct"
        }))]);

        let token = fresh_access_token(&secrets, &http, 2_000).unwrap();

        assert_eq!(token, "access-new");
        let saved = load_session(&secrets).unwrap().unwrap();
        assert_eq!(saved.refresh_token, "refresh-new");
        assert_eq!(saved.expires_at, 2_000 + 3600);
        assert_eq!(saved.id_token, "id-old");
        let requests = http.requests.lock().unwrap();
        assert_eq!(requests.len(), 1);
        assert!(
            requests[0]
                .1
                .contains(&("grant_type".into(), "refresh_token".into()))
        );
        assert!(
            requests[0]
                .1
                .contains(&("refresh_token".into(), "refresh-old".into()))
        );
        assert!(
            requests[0]
                .1
                .contains(&("client_id".into(), "oaiapp_1".into()))
        );
    }

    #[test]
    fn E04_C11_a_token_that_is_still_valid_is_used_without_a_request() {
        let secrets = MemorySecrets::default();
        save_session(&secrets, &session(10_000)).unwrap();
        let http = FakeHttp::answering(vec![]);

        assert_eq!(
            fresh_access_token(&secrets, &http, 2_000).unwrap(),
            "access-old"
        );
        assert!(http.requests.lock().unwrap().is_empty());
    }

    #[test]
    fn E04_C11_a_token_close_to_expiry_is_refreshed_early() {
        let secrets = MemorySecrets::default();
        save_session(&secrets, &session(2_100)).unwrap();
        let http = FakeHttp::answering(vec![Ok(json!({
            "access_token": "access-new", "refresh_token": "refresh-new", "expires_in": 3600
        }))]);

        assert_eq!(
            fresh_access_token(&secrets, &http, 2_000).unwrap(),
            "access-new"
        );
    }

    #[test]
    fn E04_C11_a_refresh_token_that_is_no_longer_valid_signs_the_user_out() {
        let secrets = MemorySecrets::default();
        save_session(&secrets, &session(1_000)).unwrap();
        let http = FakeHttp::answering(vec![Err(OAuthError::Rejected {
            status: 400,
            detail: "invalid_grant".into(),
        })]);

        let result = fresh_access_token(&secrets, &http, 2_000);

        assert_eq!(result, Err(OAuthError::SignInRequired));
        assert_eq!(load_session(&secrets).unwrap(), None);
    }

    #[test]
    fn a_network_failure_during_refresh_keeps_the_session() {
        let secrets = MemorySecrets::default();
        save_session(&secrets, &session(1_000)).unwrap();
        let http = FakeHttp::answering(vec![Err(OAuthError::Network("offline".into()))]);

        assert!(matches!(
            fresh_access_token(&secrets, &http, 2_000),
            Err(OAuthError::Network(_))
        ));
        assert!(load_session(&secrets).unwrap().is_some());
    }

    #[test]
    fn without_a_session_the_user_must_sign_in() {
        let secrets = MemorySecrets::default();
        assert_eq!(
            fresh_access_token(&secrets, &FakeHttp::default(), 0),
            Err(OAuthError::SignInRequired)
        );
    }

    #[test]
    fn the_debug_output_of_a_session_hides_the_tokens() {
        let text = format!("{:?}", session(1));
        assert!(
            !text.contains("access-old")
                && !text.contains("refresh-old")
                && !text.contains("id-old")
        );
    }

    #[test]
    fn the_host_id_is_created_once_and_then_stays_the_same() {
        let secrets = MemorySecrets::default();
        let first = host_id(&secrets).unwrap();
        assert!(first.starts_with("urn:uuid:"));
        assert_eq!(host_id(&secrets).unwrap(), first);
    }
}
