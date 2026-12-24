//! Tauri commands: the thin layer between the webview and the local store.

use std::sync::Mutex;

use tauri::State;

use crate::db::{Chat, Message, Project, Store};

pub struct AppState(pub Mutex<Store>);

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
