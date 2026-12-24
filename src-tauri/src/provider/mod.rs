//! The normalized provider interface. The rest of the app depends on this module only, never on a
//! specific provider's wire format.

mod openai;

use std::sync::atomic::AtomicBool;

use serde::Serialize;

pub use openai::OpenAi;

/// How a user can authenticate with a provider.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum AuthMethod {
    #[serde(rename = "oauth")]
    OAuth,
    ApiKey,
}

/// One model a provider offers.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Model {
    pub id: String,
    pub name: String,
}

/// One message of the conversation sent to the provider.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RequestMessage {
    pub role: String,
    pub content: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NormalizedRequest {
    pub model: String,
    pub messages: Vec<RequestMessage>,
}

/// What every provider's stream is converted to.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum NormalizedEvent {
    TextDelta {
        text: String,
    },
    ToolCall {
        id: String,
        name: String,
        arguments: String,
    },
    Usage {
        input_tokens: u64,
        output_tokens: u64,
    },
    Done,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ProviderError {
    /// No API key is stored for this provider.
    MissingKey,
    /// The provider answered with an error status.
    Rejected { status: u16, detail: String },
    /// The request could not be completed (offline, timeout, broken stream).
    Network(String),
}

impl std::fmt::Display for ProviderError {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::MissingKey => {
                write!(
                    formatter,
                    "No API key is saved for this provider. Add one in Settings."
                )
            }
            Self::Rejected {
                status: 401 | 403, ..
            } => write!(
                formatter,
                "The provider rejected the API key. Check it in Settings."
            ),
            Self::Rejected { status: 429, .. } => write!(
                formatter,
                "The provider is rate limiting requests or the account has no quota left."
            ),
            Self::Rejected { status, detail } => {
                write!(
                    formatter,
                    "The provider returned an error ({status}): {detail}"
                )
            }
            Self::Network(detail) => write!(formatter, "The request failed: {detail}"),
        }
    }
}

impl std::error::Error for ProviderError {}

pub trait Provider {
    fn id(&self) -> &'static str;

    /// The sign-in methods this provider supports, most preferred first.
    fn auth_methods(&self) -> Vec<AuthMethod>;

    fn list_models(&self) -> Vec<Model>;

    /// Sends the request and calls `on_event` for every normalized event, ending with `Done`.
    /// Stops early (without `Done`) once `cancel` is set.
    fn stream(
        &self,
        api_key: &str,
        request: &NormalizedRequest,
        cancel: &AtomicBool,
        on_event: &mut dyn FnMut(NormalizedEvent),
    ) -> Result<(), ProviderError>;
}
