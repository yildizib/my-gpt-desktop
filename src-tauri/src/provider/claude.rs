//! Claude through the Messages streaming API with an API key.

use std::io::{BufRead, BufReader};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use serde_json::{Value, json};

use super::openai::{describe_network_error, error_detail};
use super::{
    AuthMethod, Credential, Model, NormalizedEvent, NormalizedRequest, Provider, ProviderError,
};

const MESSAGES_URL: &str = "https://api.anthropic.com/v1/messages";
const API_VERSION: &str = "2023-06-01";
const MAX_OUTPUT_TOKENS: u32 = 8192;

pub struct Claude;

impl Provider for Claude {
    fn id(&self) -> &'static str {
        "anthropic"
    }

    fn auth_methods(&self) -> Vec<AuthMethod> {
        vec![AuthMethod::ApiKey]
    }

    fn list_models(&self) -> Vec<Model> {
        [
            ("claude-opus-5-5", "Claude Opus 5.5"),
            ("claude-sonnet-5-5", "Claude Sonnet 5.5"),
            ("claude-haiku-5-5", "Claude Haiku 5.5"),
        ]
        .into_iter()
        .map(|(id, name)| Model {
            id: id.to_owned(),
            name: name.to_owned(),
        })
        .collect()
    }

    fn stream(
        &self,
        credential: &Credential,
        request: &NormalizedRequest,
        cancel: &AtomicBool,
        on_event: &mut dyn FnMut(NormalizedEvent),
    ) -> Result<(), ProviderError> {
        let Credential::ApiKey(key) = credential else {
            return Err(ProviderError::Auth(
                "Claude can only be used with an API key".to_owned(),
            ));
        };
        let agent: ureq::Agent = ureq::Agent::config_builder()
            .http_status_as_error(false)
            .timeout_connect(Some(Duration::from_secs(15)))
            .timeout_recv_response(Some(Duration::from_secs(60)))
            .build()
            .into();
        let mut response = agent
            .post(MESSAGES_URL)
            .header("x-api-key", key)
            .header("anthropic-version", API_VERSION)
            .send_json(messages_body(request))
            .map_err(|error| ProviderError::Network(describe_network_error(&error)))?;

        let status = response.status().as_u16();
        if status != 200 {
            let text = response.body_mut().read_to_string().unwrap_or_default();
            return Err(ProviderError::Rejected {
                status,
                detail: error_detail(&text),
            });
        }
        read_messages_stream(
            BufReader::new(response.body_mut().as_reader()),
            cancel,
            on_event,
        )
    }
}

/// System messages go in the top-level `system` field; the rest are the conversation.
fn messages_body(request: &NormalizedRequest) -> Value {
    let system = request
        .messages
        .iter()
        .filter(|message| message.role == "system")
        .map(|message| message.content.as_str())
        .collect::<Vec<_>>()
        .join("\n\n");
    let conversation: Vec<Value> = request
        .messages
        .iter()
        .filter(|message| message.role != "system")
        .map(|message| json!({ "role": message.role, "content": message.content }))
        .collect();
    let mut body = json!({
        "model": request.model,
        "max_tokens": MAX_OUTPUT_TOKENS,
        "stream": true,
        "messages": conversation,
    });
    if !system.is_empty() {
        body["system"] = json!(system);
    }
    body
}

/// Reads the Messages event stream. Success is only `message_stop`.
pub(super) fn read_messages_stream(
    reader: impl BufRead,
    cancel: &AtomicBool,
    on_event: &mut dyn FnMut(NormalizedEvent),
) -> Result<(), ProviderError> {
    let mut input_tokens = 0_u64;
    let mut output_tokens = 0_u64;
    for line in reader.lines() {
        if cancel.load(Ordering::Relaxed) {
            return Ok(());
        }
        let line = line.map_err(|_| ProviderError::Network("the stream was interrupted".into()))?;
        let Some(data) = line.strip_prefix("data:").map(str::trim) else {
            continue;
        };
        let Ok(event) = serde_json::from_str::<Value>(data) else {
            continue;
        };
        match event["type"].as_str() {
            Some("message_start") => {
                input_tokens = event["message"]["usage"]["input_tokens"]
                    .as_u64()
                    .unwrap_or(0);
            }
            Some("content_block_delta") => {
                let delta = &event["delta"];
                if delta["type"].as_str() == Some("text_delta")
                    && let Some(text) = delta["text"].as_str().filter(|text| !text.is_empty())
                {
                    on_event(NormalizedEvent::TextDelta {
                        text: text.to_owned(),
                    });
                }
            }
            Some("message_delta") => {
                output_tokens = event["usage"]["output_tokens"]
                    .as_u64()
                    .unwrap_or(output_tokens);
            }
            Some("message_stop") => {
                on_event(NormalizedEvent::Usage {
                    input_tokens,
                    output_tokens,
                });
                on_event(NormalizedEvent::Done);
                return Ok(());
            }
            Some("error") => {
                let message = event["error"]["message"]
                    .as_str()
                    .unwrap_or("unknown error");
                return Err(ProviderError::Failed(message.to_owned()));
            }
            _ => {}
        }
    }
    Err(ProviderError::Network(
        "the stream ended before the answer was complete".into(),
    ))
}

#[cfg(test)]
#[allow(non_snake_case)]
mod tests {
    use std::io::Cursor;

    use super::super::RequestMessage;
    use super::*;

    fn read(fixture: &'static str) -> (Result<(), ProviderError>, Vec<NormalizedEvent>) {
        let mut events = Vec::new();
        let result = read_messages_stream(
            Cursor::new(fixture.as_bytes()),
            &AtomicBool::new(false),
            &mut |event| events.push(event),
        );
        (result, events)
    }

    #[test]
    fn E04_C14_recorded_claude_output_becomes_normalized_events() {
        let (result, events) = read(include_str!(
            "../../tests/fixtures/claude_messages_stream.txt"
        ));

        assert_eq!(result, Ok(()));
        assert_eq!(
            events,
            [
                NormalizedEvent::TextDelta {
                    text: "Hello".into()
                },
                NormalizedEvent::TextDelta {
                    text: ", world!".into()
                },
                NormalizedEvent::Usage {
                    input_tokens: 12,
                    output_tokens: 5
                },
                NormalizedEvent::Done,
            ]
        );
    }

    #[test]
    fn a_stream_error_keeps_the_partial_text_and_reports_the_failure() {
        let (result, events) = read(include_str!(
            "../../tests/fixtures/claude_messages_error.txt"
        ));

        assert_eq!(events, [NormalizedEvent::TextDelta { text: "Par".into() }]);
        assert!(result.unwrap_err().to_string().contains("Overloaded"));
    }

    #[test]
    fn a_stream_that_ends_without_message_stop_is_an_error() {
        let (result, _) = read("data: {\"type\":\"ping\"}\n\n");

        assert!(matches!(result, Err(ProviderError::Network(_))));
    }

    #[test]
    fn E04_C15_an_invalid_key_rejection_is_explained_to_the_user() {
        let error = ProviderError::Rejected {
            status: 401,
            detail: error_detail(
                r#"{"type":"error","error":{"type":"authentication_error","message":"invalid x-api-key"}}"#,
            ),
        };

        assert!(error.to_string().contains("rejected the API key"));
    }

    #[test]
    fn system_messages_move_to_the_system_field() {
        let message = |role: &str, content: &str| RequestMessage {
            role: role.into(),
            content: content.into(),
            ..Default::default()
        };
        let request = NormalizedRequest {
            model: "claude-sonnet-5-5".into(),
            messages: vec![message("system", "Be brief."), message("user", "hi")],
            ..Default::default()
        };

        let body = messages_body(&request);

        assert_eq!(body["system"], json!("Be brief."));
        assert_eq!(
            body["messages"],
            json!([{ "role": "user", "content": "hi" }])
        );
        assert_eq!(body["stream"], json!(true));
    }

    #[test]
    fn claude_only_accepts_an_api_key() {
        let request = NormalizedRequest {
            model: "m".into(),
            messages: vec![],
            ..Default::default()
        };

        let result = Claude.stream(
            &Credential::OAuth("t".into()),
            &request,
            &AtomicBool::new(false),
            &mut |_| {},
        );

        assert!(matches!(result, Err(ProviderError::Auth(_))));
    }
}
