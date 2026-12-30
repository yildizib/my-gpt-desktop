//! Tauri commands: the thin layer between the webview and the local store.

use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

use tauri::ipc::Channel;
use tauri::{Emitter, State};

use crate::attachments;
use crate::db::{
    Attachment, Chat, ChatTag, ChatUsage, Compaction, Folder, Message, MessagePage, Project, Store,
    SummarySegment, Tag, TokenUse,
};
use crate::google_oauth::{self, GoogleStatus};
use crate::oauth::{self, HttpClient, SessionStatus, UreqClient};
use crate::ollama;
use crate::provider::{
    AuthMethod, Claude, Gemini, Model, NormalizedEvent, OpenAi, Provider, RequestMessage,
    parse_account_models, provider_by_id, provider_for_model,
};
use crate::reply::{self, LocalTarget};
use crate::secrets::{SecretStore, api_key_account};

pub struct AppState(pub Mutex<Store>);

/// The encrypted vault that holds every secret.
pub struct VaultState(pub Arc<vault::Vault>);

/// The API keys and other secrets, kept in the vault.
pub struct Secrets(pub Arc<dyn SecretStore>);

/// The built-in tools the model can call.
pub struct Tools(pub Arc<crate::tools::Registry>);

/// The SSH hosts the user allows.
pub struct SshHosts(pub Arc<crate::ssh::HostStore>);

/// The MCP servers the user added.
pub struct McpServers(pub Arc<crate::mcp::McpManager>);

/// The web access tools and their settings.
pub struct Web(pub Arc<crate::web::WebAccess>);

/// Cancel flags of the answers that are streaming right now, by stream id.
#[derive(Default)]
pub struct Streams(pub Mutex<HashMap<String, Arc<AtomicBool>>>);

/// Set to stop a sign-in that is waiting for the browser.
#[derive(Default)]
pub struct SignInCancel(pub Arc<AtomicBool>);

/// The one provider wired up so far (E02 T04); more arrive with their own tasks.
const PROVIDER: OpenAi = OpenAi;

/// Takes a lock even when an earlier command panicked while holding it: the next command must
/// still read and write the database (the data stays whole, the transaction was rolled back).
fn unpoisoned<T>(mutex: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    mutex
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner)
}

fn with_store<T>(
    state: &State<'_, AppState>,
    action: impl FnOnce(&Store) -> rusqlite::Result<T>,
) -> Result<T, String> {
    let store = unpoisoned(&state.0);
    action(&store).map_err(|error| match error {
        // a refusal written for the user (for example a folder rule) is shown as it is
        rusqlite::Error::InvalidParameterName(reason) => reason,
        other => other.to_string(),
    })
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
    folder_id: Option<String>,
    model: String,
) -> Result<Chat, String> {
    with_store(&state, |store| {
        store.create_chat_in(&title, project_id.as_deref(), folder_id.as_deref(), &model)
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
pub fn list_folders(state: State<'_, AppState>) -> Result<Vec<Folder>, String> {
    with_store(&state, Store::list_folders)
}

#[tauri::command]
pub fn create_folder(
    state: State<'_, AppState>,
    name: String,
    parent_id: Option<String>,
    project_id: Option<String>,
) -> Result<Folder, String> {
    with_store(&state, |store| {
        store.create_folder(&name, parent_id.as_deref(), project_id.as_deref())
    })
}

#[tauri::command]
pub fn rename_folder(state: State<'_, AppState>, id: String, name: String) -> Result<(), String> {
    with_store(&state, |store| store.rename_folder(&id, &name))
}

#[tauri::command]
pub fn move_folder(
    state: State<'_, AppState>,
    id: String,
    parent_id: Option<String>,
    project_id: Option<String>,
) -> Result<(), String> {
    with_store(&state, |store| {
        store.move_folder(&id, parent_id.as_deref(), project_id.as_deref())
    })
}

#[tauri::command]
pub fn delete_folder(state: State<'_, AppState>, id: String) -> Result<(), String> {
    with_store(&state, |store| store.delete_folder(&id))
}

#[tauri::command]
pub fn set_chat_folder(
    state: State<'_, AppState>,
    id: String,
    folder_id: Option<String>,
) -> Result<(), String> {
    with_store(&state, |store| {
        store.set_chat_folder(&id, folder_id.as_deref())
    })
}

#[tauri::command]
pub fn list_tags(state: State<'_, AppState>) -> Result<Vec<Tag>, String> {
    with_store(&state, Store::list_tags)
}

#[tauri::command]
pub fn create_tag(state: State<'_, AppState>, name: String, color: String) -> Result<Tag, String> {
    with_store(&state, |store| store.create_tag(&name, &color))
}

#[tauri::command]
pub fn update_tag(
    state: State<'_, AppState>,
    id: String,
    name: String,
    color: String,
) -> Result<(), String> {
    with_store(&state, |store| store.update_tag(&id, &name, &color))
}

#[tauri::command]
pub fn delete_tag(state: State<'_, AppState>, id: String) -> Result<(), String> {
    with_store(&state, |store| store.delete_tag(&id))
}

#[tauri::command]
pub fn list_chat_tags(state: State<'_, AppState>) -> Result<Vec<ChatTag>, String> {
    with_store(&state, Store::list_chat_tags)
}

#[tauri::command]
pub fn add_chat_tag(
    state: State<'_, AppState>,
    chat_id: String,
    tag_id: String,
) -> Result<(), String> {
    with_store(&state, |store| store.add_chat_tag(&chat_id, &tag_id))
}

#[tauri::command]
pub fn remove_chat_tag(
    state: State<'_, AppState>,
    chat_id: String,
    tag_id: String,
) -> Result<(), String> {
    with_store(&state, |store| store.remove_chat_tag(&chat_id, &tag_id))
}

/// Gives the chat the title the AI made (only while the title is still the starting one).
#[tauri::command]
pub fn set_auto_title(
    state: State<'_, AppState>,
    id: String,
    title: String,
) -> Result<bool, String> {
    with_store(&state, |store| store.set_auto_title(&id, &title))
}

/// The active summary segments of a chat, oldest first (E26-C2).
#[tauri::command]
pub fn list_summaries(
    state: State<'_, AppState>,
    chat_id: String,
) -> Result<Vec<SummarySegment>, String> {
    with_store(&state, |store| store.list_summaries(&chat_id))
}

/// Adds a level-0 summary segment for the messages `from_id..=upto` (E26-C2).
#[tauri::command]
pub fn add_summary(
    state: State<'_, AppState>,
    chat_id: String,
    from_id: i64,
    upto: i64,
    text: String,
) -> Result<SummarySegment, String> {
    with_store(&state, |store| {
        store.add_summary(&chat_id, from_id, upto, &text)
    })
}

/// Merges neighbouring segments of one level into one segment a level up (E26-C2).
#[tauri::command]
pub fn merge_summaries(
    state: State<'_, AppState>,
    chat_id: String,
    ids: Vec<i64>,
    text: String,
) -> Result<SummarySegment, String> {
    with_store(&state, |store| store.merge_summaries(&chat_id, &ids, &text))
}

/// Keeps the token use the provider reported for an answer (E27-C1).
#[tauri::command]
pub fn set_message_usage(
    state: State<'_, AppState>,
    chat_id: String,
    message_id: i64,
    usage: TokenUse,
) -> Result<(), String> {
    with_store(&state, |store| {
        store.set_message_usage(&chat_id, message_id, usage)
    })
}

/// A chat's token use: answers and compactions apart, and the last answer's use (E27-C1).
#[tauri::command]
pub fn chat_usage(state: State<'_, AppState>, chat_id: String) -> Result<ChatUsage, String> {
    with_store(&state, |store| store.chat_usage(&chat_id))
}

/// Keeps a record of a compaction that follows the message `after_id` (E27-C2).
#[tauri::command]
pub fn add_compaction(
    state: State<'_, AppState>,
    chat_id: String,
    after_id: i64,
    before_tokens: i64,
    after_tokens: i64,
    text: String,
    usage: Option<TokenUse>,
) -> Result<Compaction, String> {
    with_store(&state, |store| {
        store.add_compaction(
            &chat_id,
            after_id,
            before_tokens,
            after_tokens,
            &text,
            usage,
        )
    })
}

/// The compactions of a chat from the message `from_id` on, in order (E27-C2).
#[tauri::command]
pub fn list_compactions(
    state: State<'_, AppState>,
    chat_id: String,
    from_id: i64,
) -> Result<Vec<Compaction>, String> {
    with_store(&state, |store| store.list_compactions(&chat_id, from_id))
}

#[tauri::command]
pub fn rename_chat(state: State<'_, AppState>, id: String, title: String) -> Result<(), String> {
    with_store(&state, |store| store.rename_chat(&id, &title))
}

#[tauri::command]
pub fn vault_entries(
    state: State<'_, AppState>,
    chat_id: String,
) -> Result<Vec<(String, String)>, String> {
    with_store(&state, |store| store.vault_entries(&chat_id))
}

#[tauri::command]
pub fn save_vault_entry(
    state: State<'_, AppState>,
    chat_id: String,
    token: String,
    value: String,
) -> Result<(), String> {
    with_store(&state, |store| {
        store.save_vault_entry(&chat_id, &token, &value)
    })
}

#[tauri::command]
pub fn outbound_snapshot(
    state: State<'_, AppState>,
    message_id: i64,
) -> Result<Option<String>, String> {
    with_store(&state, |store| store.outbound_snapshot(message_id))
}

#[tauri::command]
pub fn set_pinned(state: State<'_, AppState>, id: String, pinned: bool) -> Result<(), String> {
    with_store(&state, |store| store.set_pinned(&id, pinned))
}

#[tauri::command]
pub fn delete_chat(
    state: State<'_, AppState>,
    files: State<'_, AttachmentRoot>,
    id: String,
) -> Result<(), String> {
    with_store(&state, |store| store.delete_chat(&id))?;
    attachments::remove_chat_files(&files.0, &id);
    Ok(())
}

/// Where the copies of attached files are kept (one folder per chat).
pub struct AttachmentRoot(pub std::path::PathBuf);

/// Attaches a file to a chat. The file travels as the raw body of the call (it can be large); the
/// chat id and the name (base64 of its UTF-8 text) are headers.
#[tauri::command]
pub fn add_attachment(
    state: State<'_, AppState>,
    files: State<'_, AttachmentRoot>,
    request: tauri::ipc::Request<'_>,
) -> Result<Attachment, String> {
    use base64::Engine as _;
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err("the file was not sent".to_owned());
    };
    let header = |name: &str| {
        request
            .headers()
            .get(name)
            .and_then(|value| value.to_str().ok())
            .map(str::to_owned)
            .ok_or_else(|| format!("the call has no {name}"))
    };
    let chat_id = header("chat-id")?;
    let name = base64::engine::general_purpose::STANDARD
        .decode(header("file-name")?)
        .ok()
        .and_then(|raw| String::from_utf8(raw).ok())
        .ok_or_else(|| "the file name is not valid".to_owned())?;
    let store = unpoisoned(&state.0);
    attachments::attach(&store, &files.0, &chat_id, &name, bytes)
}

#[tauri::command]
pub fn list_attachments(
    state: State<'_, AppState>,
    chat_id: String,
) -> Result<Vec<Attachment>, String> {
    with_store(&state, |store| store.list_attachments(&chat_id))
}

/// The text of an attached file, read on this computer.
#[tauri::command]
pub fn read_attachment_text(
    state: State<'_, AppState>,
    files: State<'_, AttachmentRoot>,
    id: String,
) -> Result<attachments::ExtractedText, String> {
    let attachment = with_store(&state, |store| store.get_attachment(&id))?
        .ok_or_else(|| "the file is not attached any more".to_owned())?;
    attachments::extract_text(&files.0, &attachment)
}

/// Marks the waiting files as sent with a message.
#[tauri::command]
pub fn link_attachments(
    state: State<'_, AppState>,
    ids: Vec<String>,
    message_id: i64,
) -> Result<(), String> {
    with_store(&state, |store| store.link_attachments(&ids, message_id))
}

/// An attached image as base64 with its type, for a model that can look at it.
#[tauri::command]
pub fn read_attachment_image(
    state: State<'_, AppState>,
    files: State<'_, AttachmentRoot>,
    id: String,
) -> Result<attachments::ImageData, String> {
    let attachment = with_store(&state, |store| store.get_attachment(&id))?
        .ok_or_else(|| "the file is not attached any more".to_owned())?;
    attachments::read_image(&files.0, &attachment)
}

#[tauri::command]
pub fn remove_attachment(
    state: State<'_, AppState>,
    files: State<'_, AttachmentRoot>,
    id: String,
) -> Result<(), String> {
    let store = unpoisoned(&state.0);
    attachments::remove(&store, &files.0, &id)
}

#[tauri::command]
pub fn search_chat_ids(state: State<'_, AppState>, query: String) -> Result<Vec<String>, String> {
    with_store(&state, |store| store.search_chat_ids(&query))
}

#[tauri::command]
pub fn list_messages(state: State<'_, AppState>, chat_id: String) -> Result<Vec<Message>, String> {
    with_store(&state, |store| store.list_messages(&chat_id))
}

/// A page of a chat's messages before an id (the newest when none is given) (E26-C1).
#[tauri::command]
pub fn list_messages_page(
    state: State<'_, AppState>,
    chat_id: String,
    before_id: Option<i64>,
    limit: i64,
) -> Result<MessagePage, String> {
    with_store(&state, |store| {
        store.list_messages_page(&chat_id, before_id, limit)
    })
}

/// The messages of a chat after an id (E26-C1).
#[tauri::command]
pub fn list_messages_after(
    state: State<'_, AppState>,
    chat_id: String,
    after_id: i64,
) -> Result<Vec<Message>, String> {
    with_store(&state, |store| {
        store.list_messages_after(&chat_id, after_id)
    })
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
pub fn list_auth_methods(provider: String) -> Vec<AuthMethod> {
    provider_by_id(&provider).auth_methods()
}

fn unix_now() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |elapsed| elapsed.as_secs() as i64)
}

/// The OpenAI models offered without a signed-in account: the built-in list when an API key is
/// saved, none otherwise.
fn models_without_account(api_key_saved: bool) -> Vec<Model> {
    if api_key_saved {
        PROVIDER.list_models()
    } else {
        Vec::new()
    }
}

/// The models to offer: the signed-in account's catalog, the built-in list when only an API key is
/// saved, and no OpenAI model when neither exists. A signed-in account whose catalog cannot be fetched is an error, so the app never
/// shows models the account may not have.
#[tauri::command]
pub async fn list_models(
    secrets: State<'_, Secrets>,
    providers: Vec<String>,
) -> Result<Vec<Model>, String> {
    let secrets = Arc::clone(&secrets.0);
    let secrets_for_gemini = Arc::clone(&secrets);
    let fetched =
        tauri::async_runtime::spawn_blocking(move || -> Result<Option<Vec<Model>>, String> {
            let unavailable = |reason: String| {
                format!(
                    "Could not load the model list of your ChatGPT account ({reason}). Try signing in again."
                )
            };
            let status =
                oauth::status(secrets.as_ref()).map_err(|error| unavailable(error.to_string()))?;
            if !status.signed_in {
                // a saved API key is a connection, so it gets the built-in list; nothing else does
                let key_saved = secrets
                    .get(&api_key_account(PROVIDER.id()))
                    .map_err(|error| unavailable(error.to_string()))?
                    .is_some();
                return Ok(Some(models_without_account(key_saved)));
            }
            let token = oauth::fresh_access_token(secrets.as_ref(), &UreqClient, unix_now())
                .map_err(|error| unavailable(error.to_string()))?;
            let response = UreqClient
                .get_json("https://api.openai.com/v1/models", Some(&token))
                .map_err(|error| unavailable(error.to_string()))?;
            let models = parse_account_models(&response);
            if models.is_empty() {
                return Err(unavailable("the account returned no models".to_owned()));
            }
            Ok(Some(models))
        })
        .await
        .map_err(|error| error.to_string())??;
    let mut models = fetched.unwrap_or_default();
    // Gemini models are offered once a key is saved or a Google account is signed in.
    // Only the providers the app offers are looked up, so the keychain is not asked about the rest.
    let offered = |name: &str| providers.iter().any(|provider| provider == name);
    if offered("gemini") {
        let gemini_key_saved = secrets_for_gemini
            .get(&api_key_account(Gemini.id()))
            .ok()
            .flatten()
            .is_some();
        let google_signed_in = google_oauth::status(secrets_for_gemini.as_ref())
            .map(|status| status.signed_in)
            .unwrap_or(false);
        if gemini_key_saved || google_signed_in {
            models.extend(Gemini.list_models());
        }
    }
    // Claude models are offered once an API key is saved (account sign-in is not allowed).
    if offered("claude") {
        let claude_key_saved = secrets_for_gemini
            .get(&api_key_account(Claude.id()))
            .ok()
            .flatten()
            .is_some();
        if claude_key_saved {
            models.extend(Claude.list_models());
        }
    }
    Ok(models)
}

#[tauri::command]
pub fn google_status(secrets: State<'_, Secrets>) -> Result<GoogleStatus, String> {
    google_oauth::status(secrets.0.as_ref()).map_err(|error| error.to_string())
}

#[tauri::command]
pub fn google_save_client(
    secrets: State<'_, Secrets>,
    client_id: String,
    client_secret: String,
) -> Result<(), String> {
    google_oauth::save_client(secrets.0.as_ref(), &client_id, &client_secret)
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub fn google_remove_client(secrets: State<'_, Secrets>) -> Result<(), String> {
    google_oauth::remove_client(secrets.0.as_ref()).map_err(|error| error.to_string())
}

/// Opens the system browser and waits for the user to finish signing in with Google.
#[tauri::command]
pub async fn google_sign_in(
    secrets: State<'_, Secrets>,
    cancel: State<'_, SignInCancel>,
) -> Result<GoogleStatus, String> {
    let secrets = Arc::clone(&secrets.0);
    let cancel = Arc::clone(&cancel.0);
    cancel.store(false, Ordering::Relaxed);
    tauri::async_runtime::spawn_blocking(move || {
        let email = google_oauth::sign_in(
            secrets.as_ref(),
            &UreqClient,
            &open_in_browser,
            &cancel,
            std::time::Duration::from_secs(300),
            unix_now(),
        )
        .map_err(|error| error.to_string())?;
        Ok(GoogleStatus {
            client_configured: true,
            signed_in: true,
            email,
        })
    })
    .await
    .map_err(|_| "sign-in stopped unexpectedly".to_owned())?
}

/// Signs out and returns whether the sign-in was revoked at Google.
#[tauri::command]
pub async fn google_sign_out(secrets: State<'_, Secrets>) -> Result<bool, String> {
    let secrets = Arc::clone(&secrets.0);
    tauri::async_runtime::spawn_blocking(move || {
        google_oauth::sign_out(secrets.as_ref(), &UreqClient)
    })
    .await
    .map_err(|_| "sign-out stopped unexpectedly".to_owned())?
    .map_err(|error| error.to_string())
}

#[tauri::command]
pub fn oauth_status(secrets: State<'_, Secrets>) -> Result<SessionStatus, String> {
    oauth::status(secrets.0.as_ref()).map_err(|error| error.to_string())
}

/// Opens the system browser and waits for the user to finish signing in with ChatGPT.
#[tauri::command]
pub async fn oauth_sign_in(
    secrets: State<'_, Secrets>,
    cancel: State<'_, SignInCancel>,
) -> Result<SessionStatus, String> {
    let secrets = Arc::clone(&secrets.0);
    let cancel = Arc::clone(&cancel.0);
    cancel.store(false, Ordering::Relaxed);
    tauri::async_runtime::spawn_blocking(move || {
        let outcome = oauth::sign_in(
            secrets.as_ref(),
            &UreqClient,
            &open_in_browser,
            &cancel,
            std::time::Duration::from_secs(300),
            unix_now(),
        )
        .map_err(|error| error.to_string())?;
        Ok(SessionStatus {
            signed_in: true,
            email: outcome.email,
        })
    })
    .await
    .map_err(|_| "sign-in stopped unexpectedly".to_owned())?
}

fn open_in_browser(url: &str) -> Result<(), String> {
    crate::open_url::open_in_system_browser(url)
}

#[tauri::command]
pub fn oauth_cancel_sign_in(cancel: State<'_, SignInCancel>) {
    cancel.0.store(true, Ordering::Relaxed);
}

/// Signs out and returns whether the sign-in was revoked at the provider.
#[tauri::command]
pub async fn oauth_sign_out(secrets: State<'_, Secrets>) -> Result<bool, String> {
    let secrets = Arc::clone(&secrets.0);
    tauri::async_runtime::spawn_blocking(move || oauth::sign_out(secrets.as_ref(), &UreqClient))
        .await
        .map_err(|_| "sign-out stopped unexpectedly".to_owned())?
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub fn set_chat_model(state: State<'_, AppState>, id: String, model: String) -> Result<(), String> {
    with_store(&state, |store| store.set_model(&id, &model))
}

#[tauri::command]
pub fn has_api_key(secrets: State<'_, Secrets>, provider: String) -> Result<bool, String> {
    Ok(secrets
        .0
        .get(&api_key_account(provider_by_id(&provider).id()))?
        .is_some())
}

#[tauri::command]
pub fn save_api_key(
    secrets: State<'_, Secrets>,
    provider: String,
    key: String,
) -> Result<(), String> {
    let key = key.trim();
    if key.is_empty() {
        return Err("the API key is empty".to_owned());
    }
    secrets
        .0
        .set(&api_key_account(provider_by_id(&provider).id()), key)
}

#[tauri::command]
pub fn delete_api_key(secrets: State<'_, Secrets>, provider: String) -> Result<(), String> {
    secrets
        .0
        .delete(&api_key_account(provider_by_id(&provider).id()))
}

/// What the front end sends instead of the saved chat: the messages after masking, and the user
/// message they belong to.
#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Outbound {
    messages: Vec<RequestMessage>,
    turn_message_id: Option<i64>,
    /// A request that must not offer tools (for example the one that asks for a title).
    #[serde(default)]
    without_tools: bool,
    /// The images of the messages (kept apart from the text so the tool loop does not carry them).
    #[serde(default)]
    images: Vec<reply::OutboundImage>,
}

/// Why a provider cannot be sent images, or `None` when it can.
fn images_unsupported(provider_id: &str) -> Option<String> {
    (provider_id != PROVIDER.id()).then(|| {
        format!("{provider_id} cannot take images yet; remove the image or choose another model")
    })
}

/// Streams the answer to the chat's saved messages. Events go to `on_event`; the key stays here.
// Tauri passes each argument of a command separately, so the count follows the call from the web view.
#[allow(clippy::too_many_arguments)]
#[tauri::command]
pub async fn stream_reply(
    state: State<'_, AppState>,
    secrets: State<'_, Secrets>,
    streams: State<'_, Streams>,
    tools: State<'_, Tools>,
    chat_id: String,
    stream_id: String,
    outbound: Option<Outbound>,
    local: Option<LocalTarget>,
    on_event: Channel<NormalizedEvent>,
) -> Result<(), String> {
    let request = with_store(&state, |store| {
        Ok(match outbound {
            Some(mut outbound) => reply::attach_images(&mut outbound.messages, outbound.images)
                .and_then(|()| {
                    reply::request_with_outbound(
                        store,
                        &chat_id,
                        outbound.messages,
                        outbound.turn_message_id,
                        // local chats get no tools: Ollama is not asked to call anything
                        if outbound.without_tools
                            || ollama::is_local_model(&chat_model(store, &chat_id))
                        {
                            Vec::new()
                        } else {
                            tools.0.definitions()
                        },
                    )
                }),
            None => reply::request_for_chat(store, &chat_id),
        })
    })??;
    let has_images = request
        .messages
        .iter()
        .any(|message| !message.images.is_empty());
    let refusal = (has_images && !ollama::is_local_model(&request.model))
        .then(|| images_unsupported(provider_for_model(&request.model).id()))
        .flatten();
    if let Some(reason) = refusal {
        return Err(reason);
    }
    let cancel = Arc::new(AtomicBool::new(false));
    unpoisoned(&streams.0).insert(stream_id.clone(), Arc::clone(&cancel));
    let secrets = Arc::clone(&secrets.0);

    let outcome = tauri::async_runtime::spawn_blocking(move || {
        let mut send = |event| {
            let _ = on_event.send(event);
        };
        // a local chat never touches an account, a key or a cloud provider
        if ollama::is_local_model(&request.model) {
            return reply::stream_local(local.as_ref(), &request, &cancel, &mut send);
        }
        reply::stream_reply(
            provider_for_model(&request.model),
            secrets.as_ref(),
            &UreqClient,
            unix_now(),
            &request,
            &cancel,
            &mut send,
        )
    })
    .await;

    unpoisoned(&streams.0).remove(&stream_id);
    match outcome {
        Ok(result) => result.map_err(|error| error.to_string()),
        Err(_) => Err("the request stopped unexpectedly".to_owned()),
    }
}

/// Runs one tool call after the user approved it. The arguments are the real ones as JSON text.
/// An unknown tool or a failing tool is an error text the model is told about, not a crash.
#[tauri::command]
pub async fn run_tool(
    tools: State<'_, Tools>,
    name: String,
    arguments: String,
) -> Result<String, String> {
    let tools = Arc::clone(&tools.0);
    tauri::async_runtime::spawn_blocking(move || {
        let arguments: serde_json::Value = serde_json::from_str(&arguments)
            .map_err(|_| "The tool arguments are not valid JSON.".to_owned())?;
        tools.call(&name, &arguments)
    })
    .await
    .map_err(|error| error.to_string())?
}

/// Opens a web address in the system browser; only http and https addresses are opened.
#[tauri::command]
pub fn open_external(url: String) -> Result<(), String> {
    crate::open_url::open_in_system_browser(&url)
}

#[tauri::command]
pub fn list_ssh_hosts(hosts: State<'_, SshHosts>) -> Vec<crate::ssh::SshHost> {
    hosts.0.list()
}

/// Saves the list and returns it with the numbers of new hosts filled in.
#[tauri::command]
pub fn save_ssh_hosts(
    hosts: State<'_, SshHosts>,
    list: Vec<crate::ssh::SshHost>,
) -> Result<Vec<crate::ssh::SshHost>, String> {
    hosts.0.save(list)
}

#[tauri::command]
pub fn ssh_groups(hosts: State<'_, SshHosts>) -> Vec<String> {
    hosts.0.groups()
}

#[tauri::command]
pub fn add_ssh_group(hosts: State<'_, SshHosts>, name: String) -> Result<Vec<String>, String> {
    hosts.0.add_group(&name)
}

#[tauri::command]
pub fn delete_ssh_group(hosts: State<'_, SshHosts>, name: String) -> Result<Vec<String>, String> {
    hosts.0.delete_group(&name)
}

/// The numbers of the hosts that have a saved password or passphrase (never the secret itself).
#[tauri::command]
pub fn ssh_hosts_with_secret(hosts: State<'_, SshHosts>) -> Vec<u32> {
    hosts.0.hosts_with_secret()
}

#[tauri::command]
pub fn set_ssh_secret(hosts: State<'_, SshHosts>, id: u32, secret: String) -> Result<(), String> {
    hosts.0.set_secret(id, &secret)
}

#[tauri::command]
pub fn clear_ssh_secret(hosts: State<'_, SshHosts>, id: u32) -> Result<(), String> {
    hosts.0.clear_secret(id)
}

/// Checks a saved host with a harmless connection and says what happened.
#[tauri::command]
pub async fn test_ssh_host(
    hosts: State<'_, SshHosts>,
    id: u32,
) -> Result<crate::ssh::HostTest, String> {
    let hosts = Arc::clone(&hosts.0);
    tauri::async_runtime::spawn_blocking(move || hosts.test(&crate::ssh::SystemSsh, id))
        .await
        .map_err(|error| error.to_string())
}

/// Trusts a listed host's key after the user confirmed it in the app.
#[tauri::command]
pub async fn accept_ssh_host_key(hosts: State<'_, SshHosts>, id: u32) -> Result<(), String> {
    let hosts = Arc::clone(&hosts.0);
    tauri::async_runtime::spawn_blocking(move || hosts.accept_host_key(id))
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
pub fn list_mcp_servers(servers: State<'_, McpServers>) -> Vec<crate::mcp::McpServer> {
    servers.0.list()
}

#[tauri::command]
pub fn save_mcp_servers(
    servers: State<'_, McpServers>,
    list: Vec<crate::mcp::McpServer>,
) -> Result<(), String> {
    servers.0.save(list)
}

/// The last connection error of each server, by name.
#[tauri::command]
pub fn mcp_errors(servers: State<'_, McpServers>) -> HashMap<String, String> {
    servers.0.errors()
}

/// Connects, lists the tool names and closes; never calls a tool.
#[tauri::command]
pub async fn test_mcp_server(server: crate::mcp::McpServer) -> Result<Vec<String>, String> {
    tauri::async_runtime::spawn_blocking(move || crate::mcp::probe(&server))
        .await
        .map_err(|error| error.to_string())?
}

fn chat_model(store: &Store, chat_id: &str) -> String {
    store
        .get_chat(chat_id)
        .ok()
        .flatten()
        .map(|chat| chat.model)
        .unwrap_or_default()
}

#[tauri::command]
pub fn cancel_stream(streams: State<'_, Streams>, stream_id: String) {
    if let Some(cancel) = unpoisoned(&streams.0).get(&stream_id) {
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
pub fn get_web_settings(web: State<'_, Web>) -> crate::web::WebSettings {
    web.0.settings()
}

#[tauri::command]
pub fn save_web_settings(
    web: State<'_, Web>,
    settings: crate::web::WebSettings,
) -> Result<(), String> {
    web.0.save(settings)
}

#[tauri::command]
pub fn delete_project(state: State<'_, AppState>, id: String) -> Result<(), String> {
    with_store(&state, |store| store.delete_project(&id))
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

/// Whether a local Ollama server answers at `address`, and its models. A missing server is a normal
/// answer (`available: false`), not an error. The request is made here, not in the web view (E08-C5).
#[tauri::command]
pub async fn ollama_status(
    address: String,
    allow_remote: bool,
) -> Result<crate::ollama::OllamaStatus, String> {
    tauri::async_runtime::spawn_blocking(move || crate::ollama::status(&address, allow_remote))
        .await
        .map_err(|error| error.to_string())
}

/// Asks one local model one question. The reason for a missing answer comes back in the value.
#[tauri::command]
pub async fn ollama_ask(
    address: String,
    allow_remote: bool,
    allow_cloud: bool,
    model: String,
    prompt: String,
    images: Option<Vec<String>>,
) -> Result<crate::ollama::OllamaAnswer, String> {
    tauri::async_runtime::spawn_blocking(move || {
        crate::ollama::ask(
            &address,
            allow_remote,
            allow_cloud,
            &model,
            &prompt,
            &images.unwrap_or_default(),
        )
    })
    .await
    .map_err(|error| error.to_string())
}

/// Writes an export (one file, or a ZIP of many) to the path the user chose in the save window.
#[tauri::command]
pub async fn export_write(
    state: State<'_, AppState>,
    files: State<'_, AttachmentRoot>,
    target: String,
    entries: Vec<crate::export::ExportEntry>,
    as_zip: bool,
) -> Result<(), String> {
    with_store(&state, |store| {
        Ok(crate::export::write_export(
            store,
            &files.0,
            std::path::Path::new(&target),
            &entries,
            as_zip,
        ))
    })?
}

#[cfg(test)]
mod image_tests {
    use super::images_unsupported;

    #[test]
    #[allow(non_snake_case)]
    fn E13_C19_a_provider_that_cannot_take_images_says_so() {
        assert!(
            images_unsupported("gemini")
                .unwrap()
                .contains("cannot take images")
        );
        assert!(images_unsupported("claude").is_some());
        assert!(images_unsupported("openai").is_none());
    }
}

#[cfg(test)]
mod model_list_tests {
    use std::sync::{Arc, Mutex};

    use super::{models_without_account, unpoisoned};
    use crate::db::Store;

    #[test]
    #[allow(non_snake_case)]
    fn E12_C24_without_an_account_only_a_saved_api_key_gets_the_built_in_models() {
        assert!(models_without_account(false).is_empty());
        assert!(!models_without_account(true).is_empty());
    }

    #[test]
    #[allow(non_snake_case)]
    fn E21_C3_after_a_panic_with_the_database_locked_the_next_command_still_works() {
        let state = Arc::new(Mutex::new(Store::open_in_memory().unwrap()));
        let held = Arc::clone(&state);
        let crashed = std::thread::spawn(move || {
            let _store = held.lock().unwrap();
            panic!("a command panics while it holds the database");
        })
        .join();
        assert!(crashed.is_err());
        assert!(state.is_poisoned());
        let store = unpoisoned(&state);
        let chat = store.create_chat("After the panic", None, "").unwrap();
        assert_eq!(store.list_chats().unwrap()[0].id, chat.id);
    }
}

/// Whether the vault must be created, unlocked, or is open: "none", "locked" or "unlocked".
#[tauri::command]
pub fn vault_status(vault: State<'_, VaultState>) -> &'static str {
    vault_state_name(&vault.0)
}

fn vault_state_name(vault: &vault::Vault) -> &'static str {
    if vault.is_unlocked() {
        "unlocked"
    } else if vault.exists() {
        "locked"
    } else {
        "none"
    }
}

/// Creates the vault and returns its recovery key, to be shown once.
#[tauri::command]
pub async fn vault_create(
    vault: State<'_, VaultState>,
    password: String,
) -> Result<String, String> {
    if password.chars().count() < 8 {
        return Err("The password needs at least 8 characters.".to_owned());
    }
    let vault = Arc::clone(&vault.0);
    // Argon2 takes a moment: keep it off the thread that serves the window.
    tauri::async_runtime::spawn_blocking(move || vault.create(&password))
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn vault_unlock(vault: State<'_, VaultState>, password: String) -> Result<(), String> {
    let vault = Arc::clone(&vault.0);
    tauri::async_runtime::spawn_blocking(move || vault.unlock(&password))
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| e.to_string())
}

/// Closes the vault now and tells the window, so the unlock screen comes back.
#[tauri::command]
pub fn vault_lock(app: tauri::AppHandle, vault: State<'_, VaultState>) -> Result<(), String> {
    vault.0.lock();
    app.emit("vault-locked", ()).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn vault_change_password(
    vault: State<'_, VaultState>,
    password: String,
) -> Result<(), String> {
    if password.chars().count() < 8 {
        return Err("The password needs at least 8 characters.".to_owned());
    }
    let vault = Arc::clone(&vault.0);
    tauri::async_runtime::spawn_blocking(move || vault.change_password(&password))
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| e.to_string())
}

/// Makes a new recovery key; the old one stops working. It is returned to be shown once.
#[tauri::command]
pub async fn vault_new_recovery_key(vault: State<'_, VaultState>) -> Result<String, String> {
    let vault = Arc::clone(&vault.0);
    tauri::async_runtime::spawn_blocking(move || vault.new_recovery_key())
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| e.to_string())
}

/// Deletes the vault and every secret in it; the window goes back to the create screen.
#[tauri::command]
pub fn vault_reset(app: tauri::AppHandle, vault: State<'_, VaultState>) -> Result<(), String> {
    vault.0.reset().map_err(|e| e.to_string())?;
    app.emit("vault-locked", ()).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn vault_unlock_with_recovery(
    vault: State<'_, VaultState>,
    recovery_key: String,
) -> Result<(), String> {
    let vault = Arc::clone(&vault.0);
    tauri::async_runtime::spawn_blocking(move || vault.unlock_with_recovery(&recovery_key))
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| e.to_string())
}
