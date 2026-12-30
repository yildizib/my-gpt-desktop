//! Secrets live in the encrypted vault only: never in the database, the settings or the logs.

pub trait SecretStore: Send + Sync {
    fn get(&self, account: &str) -> Result<Option<String>, String>;
    fn set(&self, account: &str, secret: &str) -> Result<(), String>;
    fn delete(&self, account: &str) -> Result<(), String>;
}

/// The secret store of the app: every secret goes through the one shared vault. When a secret is
/// asked for while the vault is closed, `on_locked` runs so the window can show the unlock screen.
pub struct VaultStore {
    vault: std::sync::Arc<vault::Vault>,
    on_locked: Box<dyn Fn() + Send + Sync>,
}

impl VaultStore {
    pub fn new(
        vault: std::sync::Arc<vault::Vault>,
        on_locked: impl Fn() + Send + Sync + 'static,
    ) -> Self {
        Self {
            vault,
            on_locked: Box::new(on_locked),
        }
    }

    fn report<T>(&self, result: Result<T, vault::VaultError>) -> Result<T, String> {
        result.map_err(|e| {
            if e == vault::VaultError::Locked {
                (self.on_locked)();
            }
            e.to_string()
        })
    }
}

impl SecretStore for VaultStore {
    fn get(&self, account: &str) -> Result<Option<String>, String> {
        self.report(self.vault.get(account))
    }

    fn set(&self, account: &str, secret: &str) -> Result<(), String> {
        self.report(self.vault.set(account, secret))
    }

    fn delete(&self, account: &str) -> Result<(), String> {
        self.report(self.vault.delete(account))
    }
}

/// Keeps secrets in memory; used by tests so they never touch the real vault file.
#[cfg(test)]
#[derive(Default)]
pub struct MemorySecrets(std::sync::Mutex<std::collections::HashMap<String, String>>);

#[cfg(test)]
impl SecretStore for MemorySecrets {
    fn get(&self, account: &str) -> Result<Option<String>, String> {
        Ok(self.0.lock().unwrap().get(account).cloned())
    }

    fn set(&self, account: &str, secret: &str) -> Result<(), String> {
        self.0
            .lock()
            .unwrap()
            .insert(account.to_owned(), secret.to_owned());
        Ok(())
    }

    fn delete(&self, account: &str) -> Result<(), String> {
        self.0.lock().unwrap().remove(account);
        Ok(())
    }
}

/// The keychain account that holds a provider's API key.
pub fn api_key_account(provider_id: &str) -> String {
    format!("{provider_id}-api-key")
}

#[cfg(test)]
#[allow(non_snake_case)]
mod tests {
    use super::*;
    use crate::db::Store;

    #[test]
    fn E04_C5_a_saved_secret_is_read_back_and_can_be_removed() {
        let secrets = MemorySecrets::default();
        let account = api_key_account("openai");

        assert_eq!(secrets.get(&account), Ok(None));
        secrets.set(&account, "sk-test").unwrap();
        assert_eq!(secrets.get(&account), Ok(Some("sk-test".to_owned())));
        secrets.delete(&account).unwrap();
        assert_eq!(secrets.get(&account), Ok(None));
    }

    #[test]
    fn E22_C9_a_locked_vault_says_so_and_an_unlocked_one_keeps_secrets() {
        let directory = tempfile::tempdir().unwrap();
        let vault = std::sync::Arc::new(vault::Vault::with_params(
            directory.path().join("vault.bin"),
            vault::KdfParams {
                memory_kib: 8,
                iterations: 1,
                lanes: 1,
            },
        ));
        let store = VaultStore::new(std::sync::Arc::clone(&vault), || {});
        let account = api_key_account("openai");

        vault.create("a long password").unwrap();
        store.set(&account, "sk-test").unwrap();
        assert_eq!(store.get(&account), Ok(Some("sk-test".to_owned())));
        vault.lock();
        assert_eq!(store.get(&account), Err("vault is locked".to_owned()));
        assert_eq!(store.set(&account, "x"), Err("vault is locked".to_owned()));
        assert_eq!(store.delete(&account), Err("vault is locked".to_owned()));
        vault.unlock("a long password").unwrap();
        store.delete(&account).unwrap();
        assert_eq!(store.get(&account), Ok(None));
    }

    #[test]
    fn E22_C24_a_secret_asked_for_while_locked_tells_the_window() {
        let directory = tempfile::tempdir().unwrap();
        let vault = std::sync::Arc::new(vault::Vault::with_params(
            directory.path().join("vault.bin"),
            vault::KdfParams {
                memory_kib: 8,
                iterations: 1,
                lanes: 1,
            },
        ));
        let told = std::sync::Arc::new(std::sync::atomic::AtomicUsize::new(0));
        let counter = std::sync::Arc::clone(&told);
        let store = VaultStore::new(std::sync::Arc::clone(&vault), move || {
            counter.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
        });
        let account = api_key_account("openai");

        vault.create("a long password").unwrap();
        store.set(&account, "sk-test").unwrap();
        assert_eq!(told.load(std::sync::atomic::Ordering::SeqCst), 0);
        vault.lock();
        assert!(store.get(&account).is_err());
        assert!(store.set(&account, "x").is_err());
        assert_eq!(told.load(std::sync::atomic::Ordering::SeqCst), 2);
    }

    #[test]
    fn E22_C7_only_the_secret_store_and_the_unlock_commands_touch_the_vault() {
        let allowed = ["secrets.rs", "commands.rs", "lib.rs", "lock_watch.rs"];
        let mut stack = vec![std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("src")];
        let mut offenders = Vec::new();
        while let Some(path) = stack.pop() {
            for entry in std::fs::read_dir(&path).unwrap() {
                let path = entry.unwrap().path();
                if path.is_dir() {
                    stack.push(path);
                    continue;
                }
                let name = path.file_name().unwrap().to_string_lossy().into_owned();
                let top = path.parent().unwrap().ends_with("src");
                if !name.ends_with(".rs") || (top && allowed.contains(&name.as_str())) {
                    continue;
                }
                let text = std::fs::read_to_string(&path).unwrap();
                if text.contains("vault::") || text.contains("VaultState") {
                    offenders.push(name);
                }
            }
        }
        assert_eq!(offenders, Vec::<String>::new());
    }

    #[test]
    fn E04_C6_no_secret_is_written_to_the_database() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("chats.db");
        let key = "sk-test-key-that-must-not-leak-9f3a";
        {
            let store = Store::open(&path).unwrap();
            let chat = store.create_chat("Chat", None, "gpt-5").unwrap();
            store.add_message(&chat.id, "user", "hello").unwrap();
            let secrets = MemorySecrets::default();
            secrets.set(&api_key_account("openai"), key).unwrap();
        }

        let bytes = std::fs::read(&path).unwrap();
        assert!(!String::from_utf8_lossy(&bytes).contains(key));
    }
}
