//! Secrets live in the encrypted vault only: never in the database, the settings or the logs.

#[cfg(test)]
const SERVICE: &str = "app.mygpt.desktop";

pub trait SecretStore: Send + Sync {
    fn get(&self, account: &str) -> Result<Option<String>, String>;
    fn set(&self, account: &str, secret: &str) -> Result<(), String>;
    fn delete(&self, account: &str) -> Result<(), String>;
}

/// The secret store of the app: every secret goes through the one shared vault.
pub struct VaultStore(pub std::sync::Arc<vault::Vault>);

impl SecretStore for VaultStore {
    fn get(&self, account: &str) -> Result<Option<String>, String> {
        self.0.get(account).map_err(|e| e.to_string())
    }

    fn set(&self, account: &str, secret: &str) -> Result<(), String> {
        self.0.set(account, secret).map_err(|e| e.to_string())
    }

    fn delete(&self, account: &str) -> Result<(), String> {
        self.0.delete(account).map_err(|e| e.to_string())
    }
}

/// The old OS keychain store; only the tests of the old entries use it until `keyring` goes (E22-T05).
#[cfg(test)]
pub struct Keychain;

#[cfg(test)]
impl Keychain {
    fn entry(account: &str) -> Result<keyring::Entry, String> {
        keyring::Entry::new(SERVICE, account).map_err(|_| "the keychain is unavailable".to_owned())
    }
}

#[cfg(test)]
impl SecretStore for Keychain {
    fn get(&self, account: &str) -> Result<Option<String>, String> {
        match Self::entry(account)?.get_password() {
            Ok(secret) => Ok(Some(secret)),
            Err(keyring::Error::NoEntry) => Ok(None),
            Err(_) => Err("the key could not be read from the keychain".to_owned()),
        }
    }

    fn set(&self, account: &str, secret: &str) -> Result<(), String> {
        Self::entry(account)?
            .set_password(secret)
            .map_err(|_| "the key could not be saved to the keychain".to_owned())
    }

    fn delete(&self, account: &str) -> Result<(), String> {
        match Self::entry(account)?.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(_) => Err("the key could not be removed from the keychain".to_owned()),
        }
    }
}

/// Keeps secrets in memory; used by tests so they never touch the real keychain.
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
        let store = VaultStore(std::sync::Arc::clone(&vault));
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

    /// Touches the real keychain, so it only runs on request: `cargo test -- --ignored keychain`.
    #[test]
    #[ignore = "uses the real macOS Keychain"]
    fn E04_C5_keychain_round_trip() {
        let account = "e02-test-account";
        Keychain.set(account, "secret").unwrap();
        assert_eq!(Keychain.get(account), Ok(Some("secret".to_owned())));
        Keychain.delete(account).unwrap();
        assert_eq!(Keychain.get(account), Ok(None));
    }

    /// A secret that an older build saved is found, replaced and removed. The account and the
    /// secret come from the environment (a gate test seeds them with `security`); touches the real
    /// keychain, so it only runs on request.
    #[test]
    #[ignore = "uses the real macOS Keychain"]
    fn E21_C7_a_secret_saved_by_keyring_3_is_read_replaced_and_removed() {
        let account =
            std::env::var("E21_C7_ACCOUNT").unwrap_or_else(|_| "e21-c7-throwaway".to_owned());
        let old = std::env::var("E21_C7_SECRET").unwrap_or_else(|_| "written-by-v3".to_owned());

        assert_eq!(Keychain.get(&account), Ok(Some(old)));
        Keychain.set(&account, "replaced-by-v4").unwrap();
        assert_eq!(
            Keychain.get(&account),
            Ok(Some("replaced-by-v4".to_owned()))
        );
        Keychain.delete(&account).unwrap();
        assert_eq!(Keychain.get(&account), Ok(None));
    }
}
