//! The normalized provider interface. The rest of the app depends on this module only, never on a
//! specific provider's wire format.

mod claude;
mod gemini;
mod openai;

use std::sync::atomic::AtomicBool;

use serde::Serialize;

pub use claude::Claude;
pub use gemini::Gemini;
pub use openai::{OpenAi, parse_account_models};

/// How a user can authenticate with a provider.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum AuthMethod {
    #[serde(rename = "oauth")]
    OAuth,
    ApiKey,
}

/// The credential a request is sent with. `Debug` hides the value.
#[derive(Clone, PartialEq, Eq)]
pub enum Credential {
    ApiKey(String),
    /// An OAuth access token for the user's ChatGPT plan.
    OAuth(String),
    /// A Google OAuth access token and the project billed for the request.
    GoogleOAuth {
        token: String,
        project: Option<String>,
    },
}

impl std::fmt::Debug for Credential {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::ApiKey(_) => write!(formatter, "Credential::ApiKey(<hidden>)"),
            Self::OAuth(_) => write!(formatter, "Credential::OAuth(<hidden>)"),
            Self::GoogleOAuth { .. } => write!(formatter, "Credential::GoogleOAuth(<hidden>)"),
        }
    }
}

/// One model a provider offers.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Model {
    pub id: String,
    pub name: String,
}

/// One tool call the model made: the arguments are the JSON text the model wrote.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, serde::Deserialize)]
pub struct WireToolCall {
    pub id: String,
    pub name: String,
    pub arguments: String,
}

/// One message of the conversation sent to the provider. An assistant message may carry the tool
/// calls the model made, and a `tool` message answers one call by its id.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RequestMessage {
    /// Images the user attached to this message (base64 data with its type).
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub images: Vec<ImagePart>,
    pub role: String,
    pub content: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tool_calls: Option<Vec<WireToolCall>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tool_call_id: Option<String>,
}

/// An image sent with a message: its type (`image/png` ...) and its bytes as base64.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, serde::Deserialize)]
pub struct ImagePart {
    pub mime: String,
    pub data: String,
}

impl ImagePart {
    /// The image as a `data:` address, the form the cloud APIs take.
    pub fn data_url(&self) -> String {
        format!("data:{};base64,{}", self.mime, self.data)
    }
}

/// A tool offered to the model: its name, what it does and the JSON schema of its arguments.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, serde::Deserialize)]
pub struct ToolDefinition {
    pub name: String,
    pub description: String,
    pub parameters: serde_json::Value,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
pub struct NormalizedRequest {
    pub model: String,
    pub messages: Vec<RequestMessage>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub tools: Vec<ToolDefinition>,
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
    /// Nothing to authenticate with: no account is signed in and no API key is saved.
    MissingKey,
    /// Signing in or refreshing the sign-in failed; the text is safe to show.
    Auth(String),
    /// The answer started but the provider reported a failure.
    Failed(String),
    /// The provider answered with an error status.
    Rejected { status: u16, detail: String },
    /// The request could not be completed (offline, timeout, broken stream).
    Network(String),
}

impl std::fmt::Display for ProviderError {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::MissingKey => write!(
                formatter,
                "No account or API key is set up for this model. Add one in Settings."
            ),
            Self::Auth(detail) => write!(formatter, "{detail}"),
            Self::Failed(detail) => {
                write!(formatter, "The answer could not be completed: {detail}")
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
        credential: &Credential,
        request: &NormalizedRequest,
        cancel: &AtomicBool,
        on_event: &mut dyn FnMut(NormalizedEvent),
    ) -> Result<(), ProviderError>;
}

/// The provider that serves a model id.
pub fn provider_for_model(model: &str) -> &'static dyn Provider {
    if model.starts_with("claude") {
        &Claude
    } else if model.starts_with("gemini") {
        &Gemini
    } else {
        &OpenAi
    }
}

/// The provider with the given id; unknown ids fall back to OpenAI.
pub fn provider_by_id(id: &str) -> &'static dyn Provider {
    match id {
        "anthropic" => &Claude,
        "google" => &Gemini,
        _ => &OpenAi,
    }
}
