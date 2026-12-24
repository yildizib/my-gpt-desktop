//! Turns a saved chat into a provider request and runs it with the key from the secret store.

use std::sync::atomic::AtomicBool;

use crate::db::Store;
use crate::provider::{
    NormalizedEvent, NormalizedRequest, Provider, ProviderError, RequestMessage,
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
        })
        .collect();
    Ok(NormalizedRequest {
        model: chat.model,
        messages,
    })
}

pub fn stream_reply(
    provider: &dyn Provider,
    secrets: &dyn SecretStore,
    request: &NormalizedRequest,
    cancel: &AtomicBool,
    on_event: &mut dyn FnMut(NormalizedEvent),
) -> Result<(), ProviderError> {
    let key = secrets
        .get(&api_key_account(provider.id()))
        .map_err(ProviderError::Network)?
        .ok_or(ProviderError::MissingKey)?;
    provider.stream(&key, request, cancel, on_event)
}

#[cfg(test)]
#[allow(non_snake_case)]
mod tests {
    use std::cell::RefCell;

    use super::*;
    use crate::provider::Model;
    use crate::secrets::MemorySecrets;

    struct FakeProvider {
        seen_key: RefCell<Option<String>>,
        outcome: Result<(), ProviderError>,
    }

    impl Provider for FakeProvider {
        fn id(&self) -> &'static str {
            "openai"
        }
        fn auth_methods(&self) -> Vec<crate::provider::AuthMethod> {
            Vec::new()
        }
        fn list_models(&self) -> Vec<Model> {
            Vec::new()
        }
        fn stream(
            &self,
            api_key: &str,
            _request: &NormalizedRequest,
            _cancel: &AtomicBool,
            on_event: &mut dyn FnMut(NormalizedEvent),
        ) -> Result<(), ProviderError> {
            *self.seen_key.borrow_mut() = Some(api_key.to_owned());
            on_event(NormalizedEvent::Done);
            self.outcome.clone()
        }
    }

    fn provider(outcome: Result<(), ProviderError>) -> FakeProvider {
        FakeProvider {
            seen_key: RefCell::new(None),
            outcome,
        }
    }

    fn empty_request() -> NormalizedRequest {
        NormalizedRequest {
            model: "gpt-5".into(),
            messages: Vec::new(),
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
                content: "Hi".into()
            }]
        );
    }

    #[test]
    fn E02_C20_a_request_without_a_saved_key_fails_with_a_clear_error() {
        let secrets = MemorySecrets::default();
        let provider = provider(Ok(()));

        let result = stream_reply(
            &provider,
            &secrets,
            &empty_request(),
            &AtomicBool::new(false),
            &mut |_| {},
        );

        assert_eq!(result, Err(ProviderError::MissingKey));
        assert_eq!(*provider.seen_key.borrow(), None);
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

        let result = stream_reply(
            &provider,
            &secrets,
            &empty_request(),
            &AtomicBool::new(false),
            &mut |_| {},
        );

        assert_eq!(result, Err(failure));
        assert_eq!(provider.seen_key.borrow().as_deref(), Some("sk-test"));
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

        let result = stream_reply(
            &provider,
            &BrokenKeychain,
            &empty_request(),
            &AtomicBool::new(false),
            &mut |_| {},
        );

        assert!(
            matches!(result, Err(ProviderError::Network(message)) if message.contains("keychain"))
        );
        assert_eq!(*provider.seen_key.borrow(), None);
    }

    #[test]
    fn a_request_for_a_missing_chat_is_an_error() {
        let store = Store::open_in_memory().unwrap();
        assert!(request_for_chat(&store, "missing").is_err());
    }
}
