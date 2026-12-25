//! Gemini through the `streamGenerateContent` server-sent events API with an API key.

use std::io::{BufRead, BufReader};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use serde_json::{Value, json};

use super::openai::{describe_network_error, error_detail};
use super::{
    AuthMethod, Credential, Model, NormalizedEvent, NormalizedRequest, Provider, ProviderError,
};

const BASE_URL: &str = "https://generativelanguage.googleapis.com/v1beta/models";

pub struct Gemini;

impl Provider for Gemini {
    fn id(&self) -> &'static str {
        "google"
    }

    fn auth_methods(&self) -> Vec<AuthMethod> {
        vec![AuthMethod::OAuth, AuthMethod::ApiKey]
    }

    fn list_models(&self) -> Vec<Model> {
        [
            ("gemini-3.8-flash", "Gemini 3.8 Flash"),
            ("gemini-3.6-flash", "Gemini 3.6 Flash"),
            ("gemini-3.1-pro-preview", "Gemini 3.1 Pro (preview)"),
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
        if matches!(credential, Credential::OAuth(_)) {
            return Err(ProviderError::Auth(
                "Gemini needs a Google sign-in or an API key".to_owned(),
            ));
        }
        let agent: ureq::Agent = ureq::Agent::config_builder()
            .http_status_as_error(false)
            .timeout_connect(Some(Duration::from_secs(15)))
            .timeout_recv_response(Some(Duration::from_secs(60)))
            .build()
            .into();
        let url = format!("{BASE_URL}/{}:streamGenerateContent?alt=sse", request.model);
        let builder = agent.post(&url);
        let builder = match credential {
            Credential::ApiKey(key) => builder.header("x-goog-api-key", key),
            Credential::GoogleOAuth { token, project } => {
                let builder = builder.header("Authorization", format!("Bearer {token}"));
                match project {
                    Some(project) => builder.header("x-goog-user-project", project),
                    None => builder,
                }
            }
            Credential::OAuth(_) => builder,
        };
        let mut response = builder
            .send_json(generate_body(request))
            .map_err(|error| ProviderError::Network(describe_network_error(&error)))?;

        let status = response.status().as_u16();
        if status != 200 {
            let text = response.body_mut().read_to_string().unwrap_or_default();
            // an invalid key is reported as 400 by this API; show it like any rejected key
            let status = if text.contains("API_KEY_INVALID") {
                401
            } else {
                status
            };
            return Err(ProviderError::Rejected {
                status,
                detail: error_detail(&text),
            });
        }
        read_generate_stream(
            BufReader::new(response.body_mut().as_reader()),
            cancel,
            on_event,
        )
    }
}

/// System messages become `systemInstruction`; the assistant role is called `model`.
fn generate_body(request: &NormalizedRequest) -> Value {
    let system = request
        .messages
        .iter()
        .filter(|message| message.role == "system")
        .map(|message| message.content.as_str())
        .collect::<Vec<_>>()
        .join("\n\n");
    let contents: Vec<Value> = request
        .messages
        .iter()
        .filter(|message| message.role != "system")
        .map(|message| {
            let role = if message.role == "assistant" {
                "model"
            } else {
                "user"
            };
            json!({ "role": role, "parts": [{ "text": message.content }] })
        })
        .collect();
    let mut body = json!({ "contents": contents });
    if !system.is_empty() {
        body["systemInstruction"] = json!({ "parts": [{ "text": system }] });
    }
    body
}

/// Reads the event stream. The stream is complete once a chunk carries a `finishReason`.
pub(super) fn read_generate_stream(
    reader: impl BufRead,
    cancel: &AtomicBool,
    on_event: &mut dyn FnMut(NormalizedEvent),
) -> Result<(), ProviderError> {
    let (mut input_tokens, mut output_tokens) = (0_u64, 0_u64);
    for line in reader.lines() {
        if cancel.load(Ordering::Relaxed) {
            return Ok(());
        }
        let line = line.map_err(|_| ProviderError::Network("the stream was interrupted".into()))?;
        let Some(data) = line.strip_prefix("data:").map(str::trim) else {
            continue;
        };
        let Ok(chunk) = serde_json::from_str::<Value>(data) else {
            continue;
        };
        if let Some(message) = chunk["error"]["message"].as_str() {
            return Err(ProviderError::Failed(message.to_owned()));
        }
        let usage = &chunk["usageMetadata"];
        input_tokens = usage["promptTokenCount"].as_u64().unwrap_or(input_tokens);
        output_tokens = usage["candidatesTokenCount"]
            .as_u64()
            .unwrap_or(output_tokens);

        let candidate = &chunk["candidates"][0];
        for part in candidate["content"]["parts"]
            .as_array()
            .into_iter()
            .flatten()
        {
            if let Some(text) = part["text"].as_str().filter(|text| !text.is_empty()) {
                on_event(NormalizedEvent::TextDelta {
                    text: text.to_owned(),
                });
            }
        }
        match candidate["finishReason"].as_str() {
            None => {}
            Some("STOP" | "MAX_TOKENS") => {
                on_event(NormalizedEvent::Usage {
                    input_tokens,
                    output_tokens,
                });
                on_event(NormalizedEvent::Done);
                return Ok(());
            }
            Some(reason) => {
                return Err(ProviderError::Failed(format!(
                    "the answer was stopped ({})",
                    reason.to_lowercase()
                )));
            }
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
        let result = read_generate_stream(
            Cursor::new(fixture.as_bytes()),
            &AtomicBool::new(false),
            &mut |event| events.push(event),
        );
        (result, events)
    }

    #[test]
    fn E04_C24_recorded_gemini_output_becomes_normalized_events() {
        let (result, events) = read(include_str!("../../tests/fixtures/gemini_stream.txt"));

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
                    input_tokens: 9,
                    output_tokens: 4
                },
                NormalizedEvent::Done,
            ]
        );
    }

    #[test]
    fn a_blocked_answer_keeps_the_partial_text_and_says_why() {
        let (result, events) = read(include_str!("../../tests/fixtures/gemini_blocked.txt"));

        assert_eq!(events, [NormalizedEvent::TextDelta { text: "Par".into() }]);
        assert!(result.unwrap_err().to_string().contains("safety"));
    }

    #[test]
    fn a_stream_without_a_finish_reason_is_an_error() {
        let (result, _) =
            read("data: {\"candidates\":[{\"content\":{\"parts\":[{\"text\":\"x\"}]}}]}\n\n");

        assert!(matches!(result, Err(ProviderError::Network(_))));
    }

    #[test]
    fn roles_and_the_system_prompt_are_mapped_to_the_gemini_shape() {
        let message = |role: &str, content: &str| RequestMessage {
            role: role.into(),
            content: content.into(),
            ..Default::default()
        };
        let request = NormalizedRequest {
            model: "gemini-3.8-flash".into(),
            messages: vec![
                message("system", "Be brief."),
                message("user", "hi"),
                message("assistant", "hello"),
            ],
            ..Default::default()
        };

        let body = generate_body(&request);

        assert_eq!(
            body["systemInstruction"]["parts"][0]["text"],
            json!("Be brief.")
        );
        assert_eq!(body["contents"][0]["role"], json!("user"));
        assert_eq!(body["contents"][1]["role"], json!("model"));
    }

    #[test]
    fn gemini_rejects_the_openai_sign_in() {
        let request = NormalizedRequest {
            model: "m".into(),
            messages: vec![],
            ..Default::default()
        };

        let result = Gemini.stream(
            &Credential::OAuth("t".into()),
            &request,
            &AtomicBool::new(false),
            &mut |_| {},
        );

        assert!(matches!(result, Err(ProviderError::Auth(_))));
    }
}
