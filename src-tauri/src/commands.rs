//! Tauri commands: the thin layer between the webview and the local store.

use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

use tauri::State;
use tauri::ipc::Channel;

use crate::db::{Chat, Message, Project, Store};
use crate::provider::{AuthMethod, Model, NormalizedEvent, OpenAi, Provider};
use crate::reply;
use crate::secrets::{SecretStore, api_key_account};

pub struct AppState(pub Mutex<Store>);

/// The API keys, held by the OS keychain.
pub struct Secrets(pub Arc<dyn SecretStore>);

/// Cancel flags of the answers that are streaming right now, by stream id.
#[derive(Default)]
pub struct Streams(pub Mutex<HashMap<String, Arc<AtomicBool>>>);

/// The one provider wired up so far (E02 T04); more arrive with their own tasks.
const PROVIDER: OpenAi = OpenAi;

fn with_store<T>(
    state: &State<'_, AppState>,
    action: impl FnOnce(&Store) -> rusqlite::Result<T>,
) -> Result<T, String> {
    let store = state
        .0
        .lock()
        .map_err(|_| "the chat database is unavailable".to_owned())?;
    action(&store).map_err(|error| error.to_string())
}

#[tauri::command]
pub fn list_projects(state: State<'_, AppState>) -> Result<Vec<Project>, String> {
    with_store(&state, Store::list_projects)
}

#[tauri::command]
pub fn list_chats(state: State<'_, AppState>) -> Result<Vec<Chat>, String> {
    with_store(&state, Store::list_chats)
}

#[tauri::command]
pub fn create_chat(
    state: State<'_, AppState>,
    title: String,
    project_id: Option<String>,
    model: String,
) -> Result<Chat, String> {
    with_store(&state, |store| {
        store.create_chat(&title, project_id.as_deref(), &model)
    })
}

#[tauri::command]
pub fn move_chat(
    state: State<'_, AppState>,
    id: String,
    project_id: Option<String>,
) -> Result<(), String> {
    with_store(&state, |store| store.move_chat(&id, project_id.as_deref()))
}

#[tauri::command]
pub fn set_pinned(state: State<'_, AppState>, id: String, pinned: bool) -> Result<(), String> {
    with_store(&state, |store| store.set_pinned(&id, pinned))
}

#[tauri::command]
pub fn delete_chat(state: State<'_, AppState>, id: String) -> Result<(), String> {
    with_store(&state, |store| store.delete_chat(&id))
}

#[tauri::command]
pub fn search_chat_ids(state: State<'_, AppState>, query: String) -> Result<Vec<String>, String> {
    with_store(&state, |store| store.search_chat_ids(&query))
}

#[tauri::command]
pub fn list_messages(state: State<'_, AppState>, chat_id: String) -> Result<Vec<Message>, String> {
    with_store(&state, |store| store.list_messages(&chat_id))
}

#[tauri::command]
pub fn add_message(
    state: State<'_, AppState>,
    chat_id: String,
    role: String,
    text: String,
) -> Result<Message, String> {
    with_store(&state, |store| store.add_message(&chat_id, &role, &text))
}

#[tauri::command]
pub fn list_auth_methods() -> Vec<AuthMethod> {
    PROVIDER.auth_methods()
}

#[tauri::command]
pub fn list_models() -> Vec<Model> {
    PROVIDER.list_models()
}

#[tauri::command]
pub fn set_chat_model(state: State<'_, AppState>, id: String, model: String) -> Result<(), String> {
    with_store(&state, |store| store.set_model(&id, &model))
}

#[tauri::command]
pub fn has_api_key(secrets: State<'_, Secrets>) -> Result<bool, String> {
    Ok(secrets.0.get(&api_key_account(PROVIDER.id()))?.is_some())
}

#[tauri::command]
pub fn save_api_key(secrets: State<'_, Secrets>, key: String) -> Result<(), String> {
    let key = key.trim();
    if key.is_empty() {
        return Err("the API key is empty".to_owned());
    }
    secrets.0.set(&api_key_account(PROVIDER.id()), key)
}

#[tauri::command]
pub fn delete_api_key(secrets: State<'_, Secrets>) -> Result<(), String> {
    secrets.0.delete(&api_key_account(PROVIDER.id()))
}

/// Streams the answer to the chat's saved messages. Events go to `on_event`; the key stays here.
#[tauri::command]
pub async fn stream_reply(
    state: State<'_, AppState>,
    secrets: State<'_, Secrets>,
    streams: State<'_, Streams>,
    chat_id: String,
    stream_id: String,
    on_event: Channel<NormalizedEvent>,
) -> Result<(), String> {
    let request = with_store(&state, |store| Ok(reply::request_for_chat(store, &chat_id)))??;
    let cancel = Arc::new(AtomicBool::new(false));
    streams
        .0
        .lock()
        .map_err(|_| "streams are unavailable".to_owned())?
        .insert(stream_id.clone(), Arc::clone(&cancel));
    let secrets = Arc::clone(&secrets.0);

    let outcome = tauri::async_runtime::spawn_blocking(move || {
        reply::stream_reply(
            &PROVIDER,
            secrets.as_ref(),
            &request,
            &cancel,
            &mut |event| {
                let _ = on_event.send(event);
            },
        )
    })
    .await;

    if let Ok(mut running) = streams.0.lock() {
        running.remove(&stream_id);
    }
    match outcome {
        Ok(result) => result.map_err(|error| error.to_string()),
        Err(_) => Err("the request stopped unexpectedly".to_owned()),
    }
}

#[tauri::command]
pub fn cancel_stream(streams: State<'_, Streams>, stream_id: String) {
    if let Ok(running) = streams.0.lock()
        && let Some(cancel) = running.get(&stream_id)
    {
        cancel.store(true, Ordering::Relaxed);
    }
}

#[tauri::command]
pub fn create_project(
    state: State<'_, AppState>,
    name: String,
    instructions: String,
    default_model: String,
) -> Result<Project, String> {
    with_store(&state, |store| {
        store.create_project(&name, &instructions, &default_model)
    })
}

#[tauri::command]
pub fn update_project(
    state: State<'_, AppState>,
    id: String,
    name: String,
    instructions: String,
    default_model: String,
) -> Result<(), String> {
    with_store(&state, |store| {
        store.update_project(&id, &name, &instructions, &default_model)
    })
}
