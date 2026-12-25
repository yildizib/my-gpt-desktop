//! Turns a saved chat into a provider request and runs it with the account or key from the keychain.

use std::sync::atomic::AtomicBool;

use crate::db::Store;
use crate::google_oauth;
use crate::oauth::{self, HttpClient};
use crate::provider::{
    AuthMethod, Credential, NormalizedEvent, NormalizedRequest, Provider, ProviderError,
    RequestMessage, ToolDefinition,
};
use crate::secrets::{SecretStore, api_key_account};

/// The request for the next answer: the chat's current model and its saved messages, oldest first.
pub fn request_for_chat(store: &Store, chat_id: &str) -> Result<NormalizedRequest, String> {
    let chat = store
        .get_chat(chat_id)
        .map_err(|error| error.to_string())?
        .ok_or_else(|| "this chat no longer exists".to_owned())?;
    let messages = store
        .list_messages(chat_id)
        .map_err(|error| error.to_string())?
        .into_iter()
        .map(|message| RequestMessage {
            role: message.role,
            content: message.text,
            ..Default::default()
        })
        .collect();
    Ok(NormalizedRequest {
        model: chat.model,
        messages,
        ..Default::default()
    })
}

/// An image the front end sends with a request: the message it belongs to (its position in the
/// outbound messages) and the image.
#[derive(Debug, Clone, serde::Deserialize)]
pub struct OutboundImage {
    pub index: usize,
    pub mime: String,
    pub data: String,
}

/// Puts the images on their messages. An image that points to no message is an error, not ignored.
pub fn attach_images(
    messages: &mut [RequestMessage],
    images: Vec<OutboundImage>,
) -> Result<(), String> {
    for image in images {
        let message = messages
            .get_mut(image.index)
            .ok_or_else(|| "an image belongs to no message".to_owned())?;
        message.images.push(crate::provider::ImagePart {
            mime: image.mime,
            data: image.data,
        });
    }
    Ok(())
}

/// The request for the next answer when the front end supplies the outbound messages (already
/// masked). The request is saved as the snapshot of the user's message before it is used, so the
/// snapshot is the request that goes out.
pub fn request_with_outbound(
    store: &Store,
    chat_id: &str,
    outbound: Vec<RequestMessage>,
    turn_message_id: Option<i64>,
    tools: Vec<ToolDefinition>,
) -> Result<NormalizedRequest, String> {
    let chat = store
        .get_chat(chat_id)
        .map_err(|error| error.to_string())?
        .ok_or_else(|| "this chat no longer exists".to_owned())?;
    let request = NormalizedRequest {
        model: chat.model,
        messages: outbound,
        tools,
    };
    if let Some(message_id) = turn_message_id {
        // the snapshot shows the request without the bytes of the images
        let mut shown = request.clone();
        for message in &mut shown.messages {
            for image in &mut message.images {
                image.data = format!("({} bytes of {})", image.data.len() * 3 / 4, image.mime);
            }
        }
        let payload = serde_json::to_string(&shown).map_err(|error| error.to_string())?;
        store
            .save_outbound_snapshot(message_id, &payload)
            .map_err(|error| error.to_string())?;
    }
    Ok(request)
}

fn google_message(error: &oauth::OAuthError) -> String {
    match error {
        oauth::OAuthError::SignInRequired => {
            "Your Google sign-in has expired. Sign in again in Settings.".to_owned()
        }
        other => other.to_string(),
    }
}

/// A signed-in account (ChatGPT or Google) is preferred; otherwise a saved API key is used.
fn credential_for(
    provider: &dyn Provider,
    secrets: &dyn SecretStore,
    http: &dyn HttpClient,
    now: i64,
) -> Result<Credential, ProviderError> {
    if provider.id() == "google"
        && google_oauth::status(secrets)
            .map_err(|error| ProviderError::Auth(error.to_string()))?
            .signed_in
    {
        return google_oauth::fresh_access_token(secrets, http, now)
            .map(|access| Credential::GoogleOAuth {
                token: access.token,
                project: access.project,
            })
            .map_err(|error| ProviderError::Auth(google_message(&error)));
    }
    let signed_in = provider.id() == "openai"
        && provider.auth_methods().contains(&AuthMethod::OAuth)
        && oauth::status(secrets)
            .map_err(|error| ProviderError::Auth(error.to_string()))?
            .signed_in;
    if signed_in {
        return oauth::fresh_access_token(secrets, http, now)
            .map(Credential::OAuth)
            .map_err(|error| ProviderError::Auth(error.to_string()));
    }
    secrets
        .get(&api_key_account(provider.id()))
        .map_err(ProviderError::Network)?
        .map(Credential::ApiKey)
        .ok_or(ProviderError::MissingKey)
}

/// Where a local chat is answered: the Ollama address the user set up.
#[derive(Debug, Clone, PartialEq, Eq, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalTarget {
    pub address: String,
    pub allow_remote: bool,
    /// The user allowed Ollama cloud models (text sent to them leaves this computer).
    #[serde(default)]
    pub allow_cloud: bool,
}

/// Answers a local chat with the local model. It uses no account, key or cloud provider, so it works
/// without any sign-in, and when Ollama is missing the error is shown and nothing goes elsewhere.
pub fn stream_local(
    local: Option<&LocalTarget>,
    request: &NormalizedRequest,
    cancel: &AtomicBool,
    on_event: &mut dyn FnMut(NormalizedEvent),
) -> Result<(), ProviderError> {
    let target = local.ok_or_else(|| {
        ProviderError::Network("The local model address is not set up. Check Settings.".to_owned())
    })?;
    let model = request
        .model
        .strip_prefix(crate::ollama::MODEL_PREFIX)
        .unwrap_or(&request.model);
    crate::ollama::stream_chat(
        &target.address,
        target.allow_remote,
        target.allow_cloud,
        model,
        &request.messages,
        cancel,
        on_event,
    )
}

pub fn stream_reply(
    provider: &dyn Provider,
    secrets: &dyn SecretStore,
    http: &dyn HttpClient,
    now: i64,
    request: &NormalizedRequest,
    cancel: &AtomicBool,
    on_event: &mut dyn FnMut(NormalizedEvent),
) -> Result<(), ProviderError> {
    let credential = credential_for(provider, secrets, http, now)?;
    provider.stream(&credential, request, cancel, on_event)
}

#[cfg(test)]
#[allow(non_snake_case)]
mod tests {
    use std::cell::RefCell;

    use super::*;

    #[test]
    fn E03_C18_the_snapshot_is_the_request_that_is_sent() {
        let store = Store::open_in_memory().unwrap();
        let chat = store.create_chat("Masked", None, "gpt-5").unwrap();
        let message = store
            .add_message(&chat.id, "user", "mail a@b.example")
            .unwrap();
        let outbound = vec![RequestMessage {
            role: "user".to_owned(),
            content: "mail <EMAIL_1>".to_owned(),
            ..Default::default()
        }];

        let request =
            request_with_outbound(&store, &chat.id, outbound, Some(message.id), Vec::new())
                .unwrap();

        let saved = store.outbound_snapshot(message.id).unwrap().unwrap();
        assert_eq!(saved, serde_json::to_string(&request).unwrap());
        assert!(saved.contains("<EMAIL_1>"));
        assert!(!saved.contains("a@b.example"));
        assert_eq!(request.model, "gpt-5");
    }

    #[test]
    fn a_snapshot_is_deleted_with_its_message_and_none_means_not_saved() {
        let store = Store::open_in_memory().unwrap();
        let chat = store.create_chat("Masked", None, "gpt-5").unwrap();
        let message = store.add_message(&chat.id, "user", "hi").unwrap();
        request_with_outbound(&store, &chat.id, Vec::new(), None, Vec::new()).unwrap();
        assert_eq!(store.outbound_snapshot(message.id).unwrap(), None);

        request_with_outbound(&store, &chat.id, Vec::new(), Some(message.id), Vec::new()).unwrap();
        store.delete_chat(&chat.id).unwrap();
        assert_eq!(store.outbound_snapshot(message.id).unwrap(), None);
    }
    #[test]
    fn E08_C18_a_local_chat_needs_no_sign_in_and_no_key() {
        // nothing is passed that could hold an account or a key: only the local address
        let request = NormalizedRequest {
            model: "ollama:llama3.2:3b".to_owned(),
            messages: Vec::new(),
            ..Default::default()
        };
        let target = LocalTarget {
            address: "http://127.0.0.1:9".to_owned(),
            allow_remote: false,
            allow_cloud: false,
        };
        let result = stream_local(
            Some(&target),
            &request,
            &AtomicBool::new(false),
            &mut |_| {},
        );
        // nothing listens there; the failure names Ollama, never a missing account or key
        assert!(matches!(result, Err(ProviderError::Network(_))));
        assert!(!matches!(result, Err(ProviderError::MissingKey)));
    }

    #[test]
    fn E08_C19_without_a_local_address_a_local_chat_reports_it_and_sends_nothing() {
        let request = NormalizedRequest {
            model: "ollama:m".to_owned(),
            messages: Vec::new(),
            ..Default::default()
        };
        let result = stream_local(None, &request, &AtomicBool::new(false), &mut |_| {});
        assert!(matches!(result, Err(ProviderError::Network(_))));
    }

    use crate::oauth::test_support::{FakeHttp, session};
    use crate::provider::Model;
    use crate::secrets::MemorySecrets;

    struct FakeProvider {
        seen: RefCell<Option<Credential>>,
        outcome: Result<(), ProviderError>,
    }

    impl Provider for FakeProvider {
        fn id(&self) -> &'static str {
            "openai"
        }
        fn auth_methods(&self) -> Vec<AuthMethod> {
            vec![AuthMethod::OAuth, AuthMethod::ApiKey]
        }
        fn list_models(&self) -> Vec<Model> {
            Vec::new()
        }
        fn stream(
            &self,
            credential: &Credential,
            _request: &NormalizedRequest,
            _cancel: &AtomicBool,
            on_event: &mut dyn FnMut(NormalizedEvent),
        ) -> Result<(), ProviderError> {
            *self.seen.borrow_mut() = Some(credential.clone());
            on_event(NormalizedEvent::Done);
            self.outcome.clone()
        }
    }

    fn provider(outcome: Result<(), ProviderError>) -> FakeProvider {
        FakeProvider {
            seen: RefCell::new(None),
            outcome,
        }
    }

    fn run(
        provider: &FakeProvider,
        secrets: &dyn SecretStore,
        http: &FakeHttp,
    ) -> Result<(), ProviderError> {
        stream_reply(
            provider,
            secrets,
            http,
            2_000,
            &empty_request(),
            &AtomicBool::new(false),
            &mut |_| {},
        )
    }

    fn empty_request() -> NormalizedRequest {
        NormalizedRequest {
            model: "gpt-5".into(),
            messages: Vec::new(),
            ..Default::default()
        }
    }

    #[test]
    fn E02_C26_the_next_request_uses_the_model_saved_on_the_chat() {
        let store = Store::open_in_memory().unwrap();
        let chat = store.create_chat("Chat", None, "gpt-5").unwrap();
        store.add_message(&chat.id, "user", "Hi").unwrap();

        store.set_model(&chat.id, "gpt-4.1").unwrap();
        let request = request_for_chat(&store, &chat.id).unwrap();

        assert_eq!(request.model, "gpt-4.1");
        assert_eq!(
            request.messages,
            [RequestMessage {
                role: "user".into(),
                content: "Hi".into(),
                ..Default::default()
            }]
        );
    }

    #[test]
    fn E02_C20_a_request_without_a_saved_key_fails_with_a_clear_error() {
        let secrets = MemorySecrets::default();
        let provider = provider(Ok(()));

        let result = run(&provider, &secrets, &FakeHttp::default());

        assert_eq!(result, Err(ProviderError::MissingKey));
        assert_eq!(*provider.seen.borrow(), None);
    }

    #[test]
    fn E02_C19_the_key_comes_from_the_secret_store_and_a_provider_failure_is_returned() {
        let secrets = MemorySecrets::default();
        secrets.set(&api_key_account("openai"), "sk-test").unwrap();
        let failure = ProviderError::Rejected {
            status: 401,
            detail: "bad key".into(),
        };
        let provider = provider(Err(failure.clone()));

        let result = run(&provider, &secrets, &FakeHttp::default());

        assert_eq!(result, Err(failure));
        assert_eq!(
            *provider.seen.borrow(),
            Some(Credential::ApiKey("sk-test".into()))
        );
    }

    #[test]
    fn E04_C7_a_keychain_failure_is_an_error_and_the_request_is_not_sent() {
        struct BrokenKeychain;
        impl SecretStore for BrokenKeychain {
            fn get(&self, _: &str) -> Result<Option<String>, String> {
                Err("the key could not be read from the keychain".into())
            }
            fn set(&self, _: &str, _: &str) -> Result<(), String> {
                Err("the key could not be saved to the keychain".into())
            }
            fn delete(&self, _: &str) -> Result<(), String> {
                Err("the key could not be removed from the keychain".into())
            }
        }
        let provider = provider(Ok(()));

        let result = run(&provider, &BrokenKeychain, &FakeHttp::default());

        assert!(
            matches!(result, Err(ProviderError::Auth(message) | ProviderError::Network(message)) if message.contains("keychain"))
        );
        assert_eq!(*provider.seen.borrow(), None);
    }

    #[test]
    fn E04_C11_a_signed_in_account_is_preferred_and_its_expired_token_is_refreshed_first() {
        let secrets = MemorySecrets::default();
        secrets.set(&api_key_account("openai"), "sk-test").unwrap();
        crate::oauth::save_session(&secrets, &session(1_000)).unwrap();
        let http = FakeHttp::answering(vec![Ok(serde_json::json!({
            "access_token": "access-new", "refresh_token": "refresh-new", "expires_in": 3600
        }))]);
        let provider = provider(Ok(()));

        let result = run(&provider, &secrets, &http);

        assert_eq!(result, Ok(()));
        assert_eq!(
            *provider.seen.borrow(),
            Some(Credential::OAuth("access-new".into()))
        );
    }

    #[test]
    fn a_sign_in_that_can_no_longer_be_refreshed_is_reported_instead_of_using_the_api_key_silently()
    {
        let secrets = MemorySecrets::default();
        secrets.set(&api_key_account("openai"), "sk-test").unwrap();
        crate::oauth::save_session(&secrets, &session(1_000)).unwrap();
        let http = FakeHttp::answering(vec![Err(crate::oauth::OAuthError::Rejected {
            status: 400,
            detail: "invalid_grant".into(),
        })]);
        let provider = provider(Ok(()));

        let result = run(&provider, &secrets, &http);

        assert!(
            matches!(result, Err(ProviderError::Auth(message)) if message.contains("Sign in again"))
        );
        assert_eq!(*provider.seen.borrow(), None);
    }

    #[test]
    fn E04_C27_a_signed_in_google_account_is_used_for_gemini_with_its_billing_project() {
        let secrets = MemorySecrets::default();
        crate::google_oauth::save_client(&secrets, "123-abc.apps.googleusercontent.com", "s")
            .unwrap();
        secrets
            .set(
                "google-oauth-session",
                r#"{"email":null,"access_token":"g-access","refresh_token":"g-refresh","expires_at":99999}"#,
            )
            .unwrap();

        let credential = credential_for(
            &crate::provider::Gemini,
            &secrets,
            &FakeHttp::default(),
            2_000,
        )
        .unwrap();

        assert_eq!(
            credential,
            Credential::GoogleOAuth {
                token: "g-access".into(),
                project: Some("123".into())
            }
        );
    }

    #[test]
    fn a_request_for_a_missing_chat_is_an_error() {
        let store = Store::open_in_memory().unwrap();
        assert!(request_for_chat(&store, "missing").is_err());
    }

    #[test]
    #[allow(non_snake_case)]
    fn E13_C17_images_go_on_their_messages_and_the_snapshot_keeps_no_image_bytes() {
        let store = Store::open_in_memory().unwrap();
        let chat = store.create_chat("Chat", None, "gpt-5").unwrap();
        let message = store.add_message(&chat.id, "user", "look").unwrap();
        let mut messages = vec![RequestMessage {
            role: "user".into(),
            content: "look".into(),
            ..Default::default()
        }];
        attach_images(
            &mut messages,
            vec![OutboundImage {
                index: 0,
                mime: "image/png".into(),
                data: "QUJD".into(),
            }],
        )
        .unwrap();
        assert_eq!(messages[0].images.len(), 1);
        assert!(
            attach_images(
                &mut messages,
                vec![OutboundImage {
                    index: 5,
                    mime: "x".into(),
                    data: "y".into()
                }]
            )
            .is_err()
        );

        let request =
            request_with_outbound(&store, &chat.id, messages, Some(message.id), Vec::new())
                .unwrap();
        assert_eq!(request.messages[0].images[0].data, "QUJD");
        let snapshot = store.outbound_snapshot(message.id).unwrap().unwrap();
        assert!(!snapshot.contains("QUJD") && snapshot.contains("image/png"));
    }
}
