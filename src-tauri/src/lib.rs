mod attachments;
/// Reads a PDF the way an attachment is read; used by the example the release gate runs.
pub use attachments::read_pdf;
mod commands;
pub mod db;
mod export;
mod google_oauth;
mod lock_watch;
mod mcp;
mod oauth;
mod office;
mod ollama;
mod open_url;
mod provider;
mod reply;
mod secrets;
mod ssh;
mod tools;
mod web;
mod web_html;

use std::sync::{Arc, Mutex};

use tauri::{Emitter, Manager};

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let directory = app.path().app_data_dir()?;
            std::fs::create_dir_all(&directory)?;
            let store = db::Store::open(&directory.join("chats.db"))?;
            app.manage(commands::AppState(Mutex::new(store)));
            app.manage(commands::AttachmentRoot(directory.join("attachments")));
            let vault = Arc::new(vault::Vault::new(directory.join("vault.bin")));
            let handle = app.handle().clone();
            let on_locked = handle.clone();
            let secret_store: Arc<dyn secrets::SecretStore> =
                Arc::new(secrets::VaultStore::new(Arc::clone(&vault), move || {
                    let _ = on_locked.emit("vault-locked", ());
                }));
            lock_watch::watch(
                lock_watch::system_source().as_ref(),
                Arc::clone(&vault),
                move |_| {
                    let _ = handle.emit("vault-locked", ());
                },
            );
            app.manage(commands::VaultState(vault));
            app.manage(commands::Secrets(Arc::clone(&secret_store)));
            app.manage(commands::Streams::default());
            let hosts = Arc::new(ssh::HostStore::open(
                directory.join("ssh-hosts.json"),
                secret_store,
            ));
            let mut registry = tools::Registry::default();
            registry.register(Box::new(ssh::SshTool::new(
                Arc::clone(&hosts),
                Box::new(ssh::SystemSsh),
            )))?;
            let servers = Arc::new(mcp::McpManager::open(directory.join("mcp-servers.json")));
            registry.add_set(servers.clone());
            let web = Arc::new(web::WebAccess::open(directory.join("web-settings.json")));
            registry.add_set(web.clone());
            app.manage(commands::Tools(Arc::new(registry)));
            app.manage(commands::McpServers(servers));
            app.manage(commands::Web(web));
            app.manage(commands::SshHosts(hosts));
            app.manage(commands::SignInCancel::default());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::vault_status,
            commands::vault_create,
            commands::vault_unlock,
            commands::vault_unlock_with_recovery,
            commands::vault_lock,
            commands::vault_change_password,
            commands::vault_new_recovery_key,
            commands::vault_reset,
            commands::list_projects,
            commands::export_write,
            commands::list_chats,
            commands::create_chat,
            commands::move_chat,
            commands::rename_chat,
            commands::set_auto_title,
            commands::list_summaries,
            commands::add_summary,
            commands::merge_summaries,
            commands::set_message_usage,
            commands::chat_usage,
            commands::add_compaction,
            commands::list_compactions,
            commands::list_tags,
            commands::create_tag,
            commands::update_tag,
            commands::delete_tag,
            commands::list_chat_tags,
            commands::add_chat_tag,
            commands::remove_chat_tag,
            commands::list_folders,
            commands::create_folder,
            commands::rename_folder,
            commands::move_folder,
            commands::delete_folder,
            commands::set_chat_folder,
            commands::vault_entries,
            commands::outbound_snapshot,
            commands::save_vault_entry,
            commands::set_pinned,
            commands::delete_chat,
            commands::add_attachment,
            commands::list_attachments,
            commands::remove_attachment,
            commands::read_attachment_text,
            commands::link_attachments,
            commands::read_attachment_image,
            commands::search_chat_ids,
            commands::list_messages,
            commands::list_messages_page,
            commands::list_messages_after,
            commands::add_message,
            commands::create_project,
            commands::update_project,
            commands::delete_project,
            commands::get_web_settings,
            commands::save_web_settings,
            commands::list_auth_methods,
            commands::list_models,
            commands::google_status,
            commands::google_save_client,
            commands::google_remove_client,
            commands::google_sign_in,
            commands::google_sign_out,
            commands::oauth_status,
            commands::oauth_sign_in,
            commands::oauth_cancel_sign_in,
            commands::oauth_sign_out,
            commands::ollama_status,
            commands::ollama_ask,
            commands::set_chat_model,
            commands::has_api_key,
            commands::save_api_key,
            commands::delete_api_key,
            commands::stream_reply,
            commands::cancel_stream,
            commands::run_tool,
            commands::open_external,
            commands::list_ssh_hosts,
            commands::save_ssh_hosts,
            commands::ssh_groups,
            commands::add_ssh_group,
            commands::delete_ssh_group,
            commands::ssh_hosts_with_secret,
            commands::set_ssh_secret,
            commands::clear_ssh_secret,
            commands::accept_ssh_host_key,
            commands::test_ssh_host,
            commands::list_mcp_servers,
            commands::save_mcp_servers,
            commands::mcp_errors,
            commands::test_mcp_server,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(test)]
mod tests {
    // The criterion ID in the name links the test to its acceptance criterion (E01-C9).
    #[test]
    #[allow(non_snake_case)]
    fn E01_C9_E11_C4_bundle_targets_are_desktop_installers_with_icons_for_every_system() {
        let config: serde_json::Value = serde_json::from_str(include_str!("../tauri.conf.json"))
            .expect("tauri.conf.json is valid JSON");
        // "all" is every desktop installer of the system being built; no mobile target is listed
        assert_eq!(config["bundle"]["targets"], "all");
        let icons: Vec<&str> = config["bundle"]["icon"]
            .as_array()
            .expect("bundle.icon is a list")
            .iter()
            .filter_map(|icon| icon.as_str())
            .collect();
        for needed in ["icons/icon.icns", "icons/icon.ico"] {
            assert!(icons.contains(&needed), "{needed}");
            assert!(
                std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
                    .join(needed)
                    .exists()
            );
        }
    }
}
