//! Sign in with ChatGPT for open-source apps (see docs/architecture/adr/0004-oauth-feasibility.md).
//!
//! The flow: PKCE + state + nonce, system browser, a one-shot callback on 127.0.0.1, code exchange,
//! ID-token validation, and tokens kept in the macOS Keychain.

mod callback;
mod client;
mod flow;
mod idtoken;
mod pkce;
mod session;

pub(crate) use callback::CallbackServer;
pub use client::{HttpClient, UreqClient};
pub use flow::{sign_in, sign_out};
pub(crate) use pkce::{Pkce, random_token};
pub use session::{SessionStatus, fresh_access_token, status};
#[cfg(test)]
pub(crate) use session::{save_session, test_support};

pub(crate) const ISSUER: &str = "https://auth.openai.com";
pub(crate) const AUTHORIZE_URL: &str = "https://auth.openai.com/api/accounts/authorize";
pub(crate) const TOKEN_URL: &str = "https://auth.openai.com/api/accounts/oauth/token";
pub(crate) const DISCOVERY_URL: &str = "https://auth.openai.com/.well-known/openid-configuration";
pub(crate) const RESOURCE: &str = "https://api.openai.com/v1";
pub(crate) const APP_NAME: &str = "my-gpt-desktop";
pub(crate) const PLAN_USAGE_SCOPE: &str = "chatgpt.tokens.use.direct";

/// Why a sign-in step failed. Messages never contain a token, a code or a key.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum OAuthError {
    /// The callback's `state` did not match the one this attempt created.
    StateMismatch,
    /// The user denied the request or the provider reported an error on the callback.
    Denied(String),
    /// The user did not finish signing in before the timeout, or cancelled.
    Cancelled,
    /// The provider answered with an error status.
    Rejected { status: u16, detail: String },
    /// The request could not be completed.
    Network(String),
    /// A response was missing something or failed validation.
    Invalid(String),
    /// The ChatGPT plan usage permission was not granted.
    PlanUsageNotEnabled,
    /// The refresh token is no longer valid; the user must sign in again.
    SignInRequired,
    /// The keychain failed.
    Keychain(String),
}

impl std::fmt::Display for OAuthError {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::StateMismatch => {
                write!(
                    formatter,
                    "The sign-in response did not match this attempt and was rejected."
                )
            }
            Self::Denied(reason) => write!(formatter, "Sign-in was not completed ({reason})."),
            Self::Cancelled => write!(formatter, "Sign-in was cancelled or timed out."),
            Self::Rejected { status, detail } => {
                write!(
                    formatter,
                    "The sign-in service returned an error ({status}): {detail}"
                )
            }
            Self::Network(detail) => write!(formatter, "The sign-in request failed: {detail}"),
            Self::Invalid(detail) => {
                write!(formatter, "The sign-in response was not valid: {detail}")
            }
            Self::PlanUsageNotEnabled => write!(
                formatter,
                "ChatGPT plan usage was not enabled for this app. Sign in again and allow it."
            ),
            Self::SignInRequired => {
                write!(
                    formatter,
                    "Your ChatGPT sign-in has expired. Sign in again in Settings."
                )
            }
            Self::Keychain(detail) => write!(formatter, "{detail}"),
        }
    }
}

impl std::error::Error for OAuthError {}
