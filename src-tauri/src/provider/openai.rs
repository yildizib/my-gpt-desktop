//! OpenAI through the Chat Completions streaming API (server-sent events).

use std::io::{BufRead, BufReader};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use serde_json::{Value, json};

use super::{AuthMethod, Model, NormalizedEvent, NormalizedRequest, Provider, ProviderError};

const ENDPOINT: &str = "https://api.openai.com/v1/chat/completions";

pub struct OpenAi;

impl Provider for OpenAi {
    fn id(&self) -> &'static str {
        "openai"
    }

    fn auth_methods(&self) -> Vec<AuthMethod> {
        vec![AuthMethod::OAuth, AuthMethod::ApiKey]
    }

    fn list_models(&self) -> Vec<Model> {
        [
            ("gpt-5", "GPT-5"),
            ("gpt-5-mini", "GPT-5 mini"),
            ("gpt-4.1", "GPT-4.1"),
            ("gpt-4o", "GPT-4o"),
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
        api_key: &str,
        request: &NormalizedRequest,
        cancel: &AtomicBool,
        on_event: &mut dyn FnMut(NormalizedEvent),
    ) -> Result<(), ProviderError> {
        let body = json!({
            "model": request.model,
            "stream": true,
            "stream_options": { "include_usage": true },
            "messages": request
                .messages
                .iter()
                .map(|message| json!({ "role": message.role, "content": message.content }))
                .collect::<Vec<_>>(),
        });
        let agent: ureq::Agent = ureq::Agent::config_builder()
            .http_status_as_error(false)
            .timeout_connect(Some(Duration::from_secs(15)))
            .timeout_recv_response(Some(Duration::from_secs(60)))
            .build()
            .into();
        let mut response = agent
            .post(ENDPOINT)
            .header("Authorization", format!("Bearer {api_key}"))
            .send_json(&body)
            .map_err(|error| ProviderError::Network(describe_network_error(&error)))?;

        let status = response.status().as_u16();
        if status != 200 {
            let text = response.body_mut().read_to_string().unwrap_or_default();
            return Err(ProviderError::Rejected {
                status,
                detail: error_detail(&text),
            });
        }
        read_stream(
            BufReader::new(response.body_mut().as_reader()),
            cancel,
            on_event,
        )
    }
}

/// A transport error described without the request (which carries the key in a header).
fn describe_network_error(error: &ureq::Error) -> String {
    match error {
        ureq::Error::Timeout(_) => "the provider did not answer in time".to_owned(),
        ureq::Error::Io(_) | ureq::Error::ConnectionFailed | ureq::Error::HostNotFound => {
            "could not reach the provider; check the network connection".to_owned()
        }
        _ => "a network error occurred".to_owned(),
    }
}

fn error_detail(body: &str) -> String {
    serde_json::from_str::<Value>(body)
        .ok()
        .and_then(|value| value["error"]["message"].as_str().map(str::to_owned))
        .unwrap_or_else(|| "no details".to_owned())
}

/// Reads server-sent events until `[DONE]`, the end of the stream or a cancel request.
pub(super) fn read_stream(
    reader: impl BufRead,
    cancel: &AtomicBool,
    on_event: &mut dyn FnMut(NormalizedEvent),
) -> Result<(), ProviderError> {
    let mut parser = StreamParser::default();
    for line in reader.lines() {
        if cancel.load(Ordering::Relaxed) {
            return Ok(());
        }
        let line = line.map_err(|_| ProviderError::Network("the stream was interrupted".into()))?;
        for event in parser.feed_line(&line) {
            let finished = event == NormalizedEvent::Done;
            on_event(event);
            if finished {
                return Ok(());
            }
        }
    }
    Err(ProviderError::Network(
        "the stream ended before the answer was complete".into(),
    ))
}

#[derive(Default)]
struct PendingToolCall {
    id: String,
    name: String,
    arguments: String,
}

/// Converts one SSE line at a time into normalized events.
#[derive(Default)]
pub(super) struct StreamParser {
    tool_calls: Vec<PendingToolCall>,
}

impl StreamParser {
    pub(super) fn feed_line(&mut self, line: &str) -> Vec<NormalizedEvent> {
        let Some(data) = line.strip_prefix("data:").map(str::trim) else {
            return Vec::new();
        };
        if data == "[DONE]" {
            return vec![NormalizedEvent::Done];
        }
        let Ok(chunk) = serde_json::from_str::<Value>(data) else {
            return Vec::new();
        };

        let mut events = Vec::new();
        let choice = &chunk["choices"][0];
        if let Some(text) = choice["delta"]["content"]
            .as_str()
            .filter(|text| !text.is_empty())
        {
            events.push(NormalizedEvent::TextDelta {
                text: text.to_owned(),
            });
        }
        if let Some(calls) = choice["delta"]["tool_calls"].as_array() {
            for call in calls {
                self.collect_tool_call(call);
            }
        }
        if choice["finish_reason"].as_str() == Some("tool_calls") {
            events.extend(
                self.tool_calls
                    .drain(..)
                    .map(|call| NormalizedEvent::ToolCall {
                        id: call.id,
                        name: call.name,
                        arguments: call.arguments,
                    }),
            );
        }
        if let Some(usage) = chunk["usage"].as_object() {
            events.push(NormalizedEvent::Usage {
                input_tokens: usage["prompt_tokens"].as_u64().unwrap_or(0),
                output_tokens: usage["completion_tokens"].as_u64().unwrap_or(0),
            });
        }
        events
    }

    fn collect_tool_call(&mut self, call: &Value) {
        let index = call["index"].as_u64().unwrap_or(0) as usize;
        if self.tool_calls.len() <= index {
            self.tool_calls
                .resize_with(index + 1, PendingToolCall::default);
        }
        let pending = &mut self.tool_calls[index];
        if let Some(id) = call["id"].as_str() {
            pending.id = id.to_owned();
        }
        if let Some(name) = call["function"]["name"].as_str() {
            pending.name = name.to_owned();
        }
        if let Some(arguments) = call["function"]["arguments"].as_str() {
            pending.arguments.push_str(arguments);
        }
    }
}

#[cfg(test)]
#[allow(non_snake_case)]
mod tests {
    use std::io::Cursor;

    use super::*;

    fn run(fixture: &str) -> (Vec<NormalizedEvent>, Result<(), ProviderError>) {
        let mut events = Vec::new();
        let result = read_stream(
            Cursor::new(fixture.as_bytes()),
            &AtomicBool::new(false),
            &mut |event| events.push(event),
        );
        (events, result)
    }

    #[test]
    fn E02_C17_the_provider_lists_models_and_events_have_a_stable_wire_shape() {
        let models = OpenAi.list_models();
        assert!(models.iter().any(|model| model.id == "gpt-5"));
        assert!(models.iter().all(|model| !model.name.is_empty()));

        let wire = |event: &NormalizedEvent| serde_json::to_value(event).unwrap();
        assert_eq!(
            wire(&NormalizedEvent::TextDelta { text: "x".into() }),
            json!({ "type": "text_delta", "text": "x" })
        );
        assert_eq!(
            wire(&NormalizedEvent::ToolCall {
                id: "1".into(),
                name: "n".into(),
                arguments: "{}".into()
            }),
            json!({ "type": "tool_call", "id": "1", "name": "n", "arguments": "{}" })
        );
        assert_eq!(
            wire(&NormalizedEvent::Usage {
                input_tokens: 1,
                output_tokens: 2
            }),
            json!({ "type": "usage", "input_tokens": 1, "output_tokens": 2 })
        );
        assert_eq!(wire(&NormalizedEvent::Done), json!({ "type": "done" }));
    }

    #[test]
    fn E04_C4_the_provider_declares_its_auth_methods_in_a_form_the_ui_can_read() {
        let methods = OpenAi.auth_methods();

        assert_eq!(methods, [AuthMethod::OAuth, AuthMethod::ApiKey]);
        assert_eq!(
            serde_json::to_value(&methods).unwrap(),
            json!(["oauth", "apiKey"])
        );
    }

    #[test]
    fn E02_C18_a_recorded_text_stream_becomes_ordered_normalized_events() {
        let (events, result) = run(include_str!("../../tests/fixtures/openai_text_stream.txt"));

        assert_eq!(result, Ok(()));
        assert_eq!(
            events,
            [
                NormalizedEvent::TextDelta {
                    text: "Hello".into()
                },
                NormalizedEvent::TextDelta {
                    text: ", wor".into()
                },
                NormalizedEvent::TextDelta { text: "ld!".into() },
                NormalizedEvent::Usage {
                    input_tokens: 12,
                    output_tokens: 3
                },
                NormalizedEvent::Done,
            ]
        );
    }

    #[test]
    fn E02_C18_a_recorded_tool_call_stream_joins_the_argument_fragments() {
        let (events, result) = run(include_str!(
            "../../tests/fixtures/openai_tool_call_stream.txt"
        ));

        assert_eq!(result, Ok(()));
        assert_eq!(
            events,
            [
                NormalizedEvent::ToolCall {
                    id: "call_abc".into(),
                    name: "read_logs".into(),
                    arguments: "{\"host\":\"api-01\"}".into()
                },
                NormalizedEvent::Usage {
                    input_tokens: 40,
                    output_tokens: 9
                },
                NormalizedEvent::Done,
            ]
        );
    }

    #[test]
    fn E02_C20_a_stream_cut_off_before_the_end_is_a_network_error_not_a_crash() {
        let (events, result) = run("data: {\"choices\":[{\"delta\":{\"content\":\"Par\"}}]}\n\n");

        assert_eq!(events, [NormalizedEvent::TextDelta { text: "Par".into() }]);
        assert!(matches!(result, Err(ProviderError::Network(_))));
    }

    #[test]
    fn E02_C20_garbage_lines_are_skipped_instead_of_failing_the_stream() {
        let (events, result) = run(": keep-alive\ndata: not json\n\ndata: [DONE]\n");

        assert_eq!(result, Ok(()));
        assert_eq!(events, [NormalizedEvent::Done]);
    }

    #[test]
    fn E02_C15_a_cancelled_stream_stops_without_finishing_or_failing() {
        let cancel = AtomicBool::new(true);
        let mut events = Vec::new();

        let result = read_stream(
            Cursor::new(include_str!("../../tests/fixtures/openai_text_stream.txt").as_bytes()),
            &cancel,
            &mut |event| events.push(event),
        );

        assert_eq!(result, Ok(()));
        assert!(events.is_empty());
    }

    #[test]
    fn E02_C20_error_messages_are_readable_and_never_contain_the_key() {
        let key = "sk-test-secret-key";
        let rejected = ProviderError::Rejected {
            status: 401,
            detail: "Incorrect API key provided".into(),
        };
        let messages = [
            rejected.to_string(),
            ProviderError::MissingKey.to_string(),
            ProviderError::Network("could not reach the provider".into()).to_string(),
            ProviderError::Rejected {
                status: 429,
                detail: String::new(),
            }
            .to_string(),
        ];

        assert!(messages[0].contains("rejected the API key"));
        assert!(messages[1].contains("Settings"));
        assert!(messages[3].contains("rate limiting"));
        assert!(messages.iter().all(|message| !message.contains(key)));
        assert_eq!(
            error_detail(r#"{"error":{"message":"No such model"}}"#),
            "No such model"
        );
        assert_eq!(error_detail("<html>"), "no details");
    }
}
