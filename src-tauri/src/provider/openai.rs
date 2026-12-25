//! OpenAI through the Chat Completions streaming API (server-sent events).

use std::io::{BufRead, BufReader};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use serde_json::{Value, json};

use super::{
    AuthMethod, Credential, Model, NormalizedEvent, NormalizedRequest, Provider, ProviderError,
    RequestMessage,
};

const CHAT_COMPLETIONS_URL: &str = "https://api.openai.com/v1/chat/completions";
const RESPONSES_URL: &str = "https://api.openai.com/v1/responses";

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
        credential: &Credential,
        request: &NormalizedRequest,
        cancel: &AtomicBool,
        on_event: &mut dyn FnMut(NormalizedEvent),
    ) -> Result<(), ProviderError> {
        let (endpoint, token, body) = match credential {
            Credential::ApiKey(key) => (CHAT_COMPLETIONS_URL, key, chat_completions_body(request)),
            Credential::OAuth(token) => (RESPONSES_URL, token, responses_body(request)),
            Credential::GoogleOAuth { .. } => {
                return Err(ProviderError::Auth(
                    "A Google sign-in cannot be used with OpenAI models".to_owned(),
                ));
            }
        };
        let agent: ureq::Agent = ureq::Agent::config_builder()
            .http_status_as_error(false)
            .timeout_connect(Some(Duration::from_secs(15)))
            .timeout_recv_response(Some(Duration::from_secs(60)))
            .build()
            .into();
        let mut response = agent
            .post(endpoint)
            .header("Authorization", format!("Bearer {token}"))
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
        let reader = BufReader::new(response.body_mut().as_reader());
        match credential {
            Credential::ApiKey(_) => read_stream(reader, cancel, on_event),
            Credential::OAuth(_) | Credential::GoogleOAuth { .. } => {
                read_responses_stream(reader, cancel, on_event)
            }
        }
    }
}

fn chat_completions_body(request: &NormalizedRequest) -> Value {
    let mut body = json!({
        "model": request.model,
        "stream": true,
        "stream_options": { "include_usage": true },
        "messages": request.messages.iter().map(chat_completions_message).collect::<Vec<_>>(),
    });
    if !request.tools.is_empty() {
        body["tools"] = request
            .tools
            .iter()
            .map(|tool| {
                json!({
                    "type": "function",
                    "function": {
                        "name": tool.name,
                        "description": tool.description,
                        "parameters": tool.parameters,
                    },
                })
            })
            .collect();
    }
    body
}

/// One message in the Chat Completions form: tool calls ride on the assistant message and a tool
/// result answers one call by its id.
fn chat_completions_message(message: &RequestMessage) -> Value {
    let mut wire = json!({ "role": message.role, "content": message.content });
    if !message.images.is_empty() {
        let mut parts = vec![json!({ "type": "text", "text": message.content })];
        for image in &message.images {
            parts.push(json!({ "type": "image_url", "image_url": { "url": image.data_url() } }));
        }
        wire["content"] = json!(parts);
    }
    if let Some(calls) = &message.tool_calls {
        wire["tool_calls"] = calls
            .iter()
            .map(|call| {
                json!({
                    "id": call.id,
                    "type": "function",
                    "function": { "name": call.name, "arguments": call.arguments },
                })
            })
            .collect();
    }
    if let Some(id) = &message.tool_call_id {
        wire["tool_call_id"] = json!(id);
    }
    wire
}

/// The Responses API body used with a ChatGPT sign-in: nothing is stored and the answer streams.
fn responses_body(request: &NormalizedRequest) -> Value {
    let mut body = json!({
        "model": request.model,
        "store": false,
        "stream": true,
        "input": request.messages.iter().flat_map(responses_items).collect::<Vec<_>>(),
    });
    if !request.tools.is_empty() {
        body["tools"] = request
            .tools
            .iter()
            .map(|tool| {
                json!({
                    "type": "function",
                    "name": tool.name,
                    "description": tool.description,
                    "parameters": tool.parameters,
                })
            })
            .collect();
    }
    body
}

/// The Responses API has no tool fields on a message: a tool call is its own item, and so is the
/// result of a call.
fn responses_items(message: &RequestMessage) -> Vec<Value> {
    if let Some(id) = &message.tool_call_id {
        return vec![
            json!({ "type": "function_call_output", "call_id": id, "output": message.content }),
        ];
    }
    let mut items = Vec::new();
    if !message.content.is_empty() || message.tool_calls.is_none() {
        let content = if message.images.is_empty() {
            json!(message.content)
        } else {
            let mut parts = vec![json!({ "type": "input_text", "text": message.content })];
            for image in &message.images {
                parts.push(json!({ "type": "input_image", "image_url": image.data_url() }));
            }
            json!(parts)
        };
        items.push(json!({ "role": message.role, "content": content }));
    }
    for call in message.tool_calls.iter().flatten() {
        items.push(json!({
            "type": "function_call",
            "call_id": call.id,
            "name": call.name,
            "arguments": call.arguments,
        }));
    }
    items
}

/// The models of a signed-in account: the entries meant for display, in the server's order.
pub fn parse_account_models(response: &Value) -> Vec<Model> {
    response["models"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|model| model["visibility"].as_str() == Some("list"))
        .filter_map(|model| {
            let id = model["slug"].as_str()?;
            Some(Model {
                id: id.to_owned(),
                name: model["display_name"].as_str().unwrap_or(id).to_owned(),
            })
        })
        .collect()
}

/// A transport error described without the request (which carries the key in a header).
pub(super) fn describe_network_error(error: &ureq::Error) -> String {
    match error {
        ureq::Error::Timeout(_) => "the provider did not answer in time".to_owned(),
        ureq::Error::Io(_) | ureq::Error::ConnectionFailed | ureq::Error::HostNotFound => {
            "could not reach the provider; check the network connection".to_owned()
        }
        _ => "a network error occurred".to_owned(),
    }
}

pub(super) fn error_detail(body: &str) -> String {
    serde_json::from_str::<Value>(body)
        .ok()
        .and_then(|value| value["error"]["message"].as_str().map(str::to_owned))
        .unwrap_or_else(|| "no details".to_owned())
}

/// Reads the Responses API event stream. Success is only `response.completed`.
pub(super) fn read_responses_stream(
    reader: impl BufRead,
    cancel: &AtomicBool,
    on_event: &mut dyn FnMut(NormalizedEvent),
) -> Result<(), ProviderError> {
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
            Some("response.output_text.delta") => {
                if let Some(text) = event["delta"].as_str().filter(|text| !text.is_empty()) {
                    on_event(NormalizedEvent::TextDelta {
                        text: text.to_owned(),
                    });
                }
            }
            Some("response.output_item.done")
                if event["item"]["type"].as_str() == Some("function_call") =>
            {
                let item = &event["item"];
                on_event(NormalizedEvent::ToolCall {
                    id: item["call_id"].as_str().unwrap_or_default().to_owned(),
                    name: item["name"].as_str().unwrap_or_default().to_owned(),
                    arguments: item["arguments"].as_str().unwrap_or_default().to_owned(),
                });
            }
            Some("response.completed") => {
                let usage = &event["response"]["usage"];
                if usage.is_object() {
                    on_event(NormalizedEvent::Usage {
                        input_tokens: usage["input_tokens"].as_u64().unwrap_or(0),
                        output_tokens: usage["output_tokens"].as_u64().unwrap_or(0),
                    });
                }
                on_event(NormalizedEvent::Done);
                return Ok(());
            }
            Some("response.failed") => {
                return Err(ProviderError::Failed(failure_text(
                    &event["response"]["error"],
                )));
            }
            Some("response.incomplete") => {
                return Err(ProviderError::Failed("the answer was cut short".into()));
            }
            Some("error") => return Err(ProviderError::Failed(failure_text(&event))),
            _ => {}
        }
    }
    Err(ProviderError::Network(
        "the stream ended before the answer was complete".into(),
    ))
}

/// A readable reason for a failed response; known usage-limit codes get a plain explanation.
fn failure_text(error: &Value) -> String {
    match error["code"].as_str() {
        Some("subscription_sharing_usage_limit_exceeded") => {
            "your ChatGPT plan usage limit for this app was reached".to_owned()
        }
        Some("subscription_sharing_usage_unavailable") => {
            "ChatGPT plan usage is not available for this account".to_owned()
        }
        Some(code) => code.to_owned(),
        None => error["message"]
            .as_str()
            .unwrap_or("unknown error")
            .to_owned(),
    }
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
    fn E04_C13_a_responses_stream_becomes_normalized_events_and_ends_on_completed() {
        let mut events = Vec::new();
        let result = read_responses_stream(
            Cursor::new(
                include_str!("../../tests/fixtures/openai_responses_stream.txt").as_bytes(),
            ),
            &AtomicBool::new(false),
            &mut |event| events.push(event),
        );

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
                    input_tokens: 11,
                    output_tokens: 4
                },
                NormalizedEvent::Done,
            ]
        );
    }

    #[test]
    fn a_failed_response_keeps_the_partial_text_and_explains_a_usage_limit() {
        let mut events = Vec::new();
        let result = read_responses_stream(
            Cursor::new(
                include_str!("../../tests/fixtures/openai_responses_failed.txt").as_bytes(),
            ),
            &AtomicBool::new(false),
            &mut |event| events.push(event),
        );

        assert_eq!(events, [NormalizedEvent::TextDelta { text: "Par".into() }]);
        let error = result.unwrap_err().to_string();
        assert!(error.contains("usage limit"), "{error}");
    }

    #[test]
    fn a_responses_stream_that_ends_without_completed_is_an_error() {
        let result = read_responses_stream(
            Cursor::new(
                b"data: {\"type\":\"response.output_text.delta\",\"delta\":\"x\"}\n\n".as_slice(),
            ),
            &AtomicBool::new(false),
            &mut |_| {},
        );

        assert!(matches!(result, Err(ProviderError::Network(_))));
    }

    #[test]
    fn the_models_of_a_signed_in_account_keep_only_listed_entries_in_server_order() {
        let response: Value =
            serde_json::from_str(include_str!("../../tests/fixtures/openai_models.json")).unwrap();

        let models = parse_account_models(&response);

        assert_eq!(
            models,
            [
                Model {
                    id: "model-a".into(),
                    name: "Model A".into()
                },
                Model {
                    id: "model-b".into(),
                    name: "model-b".into()
                },
            ]
        );
    }

    #[test]
    fn the_request_bodies_never_store_and_the_oauth_body_streams() {
        let request = NormalizedRequest {
            model: "m".into(),
            messages: vec![super::super::RequestMessage {
                role: "user".into(),
                content: "hi".into(),
                ..Default::default()
            }],
            ..Default::default()
        };

        let body = responses_body(&request);

        assert_eq!(body["store"], json!(false));
        assert_eq!(body["stream"], json!(true));
        assert_eq!(body["input"], json!([{ "role": "user", "content": "hi" }]));
        assert_eq!(
            chat_completions_body(&request)["messages"][0]["content"],
            json!("hi")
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

#[cfg(test)]
#[allow(non_snake_case)]
mod tool_tests {
    use serde_json::json;

    use super::*;
    use crate::provider::ToolDefinition;

    fn request_with_tool() -> NormalizedRequest {
        NormalizedRequest {
            model: "gpt-5".into(),
            tools: vec![ToolDefinition {
                name: "ssh".into(),
                description: "Run a command".into(),
                parameters: json!({ "type": "object" }),
            }],
            ..Default::default()
        }
    }

    #[test]
    fn E06_C1_a_registered_tool_is_in_both_request_bodies() {
        let chat = chat_completions_body(&request_with_tool());
        assert_eq!(chat["tools"][0]["function"]["name"], json!("ssh"));
        assert_eq!(
            chat["tools"][0]["function"]["parameters"],
            json!({ "type": "object" })
        );
        let responses = responses_body(&request_with_tool());
        assert_eq!(responses["tools"][0]["name"], json!("ssh"));
    }

    #[test]
    fn E06_C1_without_tools_the_body_has_no_tools_field() {
        let body = chat_completions_body(&NormalizedRequest::default());
        assert!(body.get("tools").is_none());
    }

    #[test]
    #[allow(non_snake_case)]
    fn E13_C17_an_image_goes_to_openai_as_an_image_part_in_both_forms() {
        let request = NormalizedRequest {
            model: "gpt-5".into(),
            messages: vec![super::super::RequestMessage {
                role: "user".into(),
                content: "what is this".into(),
                images: vec![super::super::ImagePart {
                    mime: "image/png".into(),
                    data: "QUJD".into(),
                }],
                ..Default::default()
            }],
            ..Default::default()
        };
        let responses = responses_body(&request);
        assert_eq!(responses["input"][0]["content"][1]["type"], "input_image");
        assert_eq!(
            responses["input"][0]["content"][1]["image_url"],
            "data:image/png;base64,QUJD"
        );
        let chat = chat_completions_body(&request);
        assert_eq!(
            chat["messages"][0]["content"][1]["image_url"]["url"],
            "data:image/png;base64,QUJD"
        );
        assert_eq!(chat["messages"][0]["content"][0]["text"], "what is this");
    }
}
