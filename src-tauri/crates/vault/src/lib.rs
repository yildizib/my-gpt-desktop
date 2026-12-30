//! An encrypted secret vault. It knows nothing about Tauri or the OS keychain.
//!
//! One file holds a map `account -> secret`. A random data key encrypts the map; the data key is
//! wrapped twice, once by a key derived from the master password (Argon2id) and once by the
//! recovery key. The whole header is authenticated, so one changed byte anywhere is an error.
//!
//! File layout (all integers big endian):
//! `magic(4) version(1) m_kib(4) t(4) p(4) salt(16) pw_nonce(24) pw_wrap(48) rec_nonce(24)
//! rec_wrap(48) data_nonce(24) data_ciphertext(rest)`.

use std::collections::BTreeMap;
use std::fmt;
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};

use argon2::{Algorithm, Argon2, Params, Version};
use chacha20poly1305::aead::{Aead, KeyInit, Payload};
use chacha20poly1305::{XChaCha20Poly1305, XNonce};
use zeroize::{Zeroize, Zeroizing};

const MAGIC: &[u8; 4] = b"MGV1";
const VERSION: u8 = 1;
const SALT_LEN: usize = 16;
const NONCE_LEN: usize = 24;
const KEY_LEN: usize = 32;
const WRAP_LEN: usize = KEY_LEN + 16;
const PARAMS_END: usize = 4 + 1 + 12;
const SALT_END: usize = PARAMS_END + SALT_LEN;
const PW_WRAP_END: usize = SALT_END + NONCE_LEN + WRAP_LEN;
const REC_WRAP_END: usize = PW_WRAP_END + NONCE_LEN + WRAP_LEN;
const HEADER_LEN: usize = REC_WRAP_END + NONCE_LEN;
const MAX_MEMORY_KIB: u32 = 1024 * 1024;
const MAX_ITERATIONS: u32 = 16;
const MAX_LANES: u32 = 16;

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum VaultError {
    /// The vault is closed: unlock it first.
    Locked,
    /// There is no vault file yet.
    NotCreated,
    /// A vault file exists already.
    AlreadyExists,
    /// The password or the recovery key is wrong.
    WrongSecret,
    /// The file is damaged or not a vault.
    Corrupt,
    /// The file could not be read or written.
    Io(String),
}

impl fmt::Display for VaultError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Locked => f.write_str("vault is locked"),
            Self::NotCreated => f.write_str("vault has not been created"),
            Self::AlreadyExists => f.write_str("vault already exists"),
            Self::WrongSecret => f.write_str("wrong password or recovery key"),
            Self::Corrupt => f.write_str("vault file is damaged"),
            Self::Io(why) => write!(f, "vault file error: {why}"),
        }
    }
}

impl std::error::Error for VaultError {}

/// Argon2id cost. The defaults are for real use; tests pass a cheap set.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct KdfParams {
    pub memory_kib: u32,
    pub iterations: u32,
    pub lanes: u32,
}

impl Default for KdfParams {
    fn default() -> Self {
        Self {
            memory_kib: 64 * 1024,
            iterations: 3,
            lanes: 1,
        }
    }
}

type Key = Zeroizing<[u8; KEY_LEN]>;

#[derive(Clone)]
struct Wrap {
    nonce: [u8; NONCE_LEN],
    ct: [u8; WRAP_LEN],
}

#[derive(Clone)]
struct Header {
    params: KdfParams,
    salt: [u8; SALT_LEN],
    pw_wrap: Wrap,
    rec_wrap: Wrap,
}

struct Unlocked {
    header: Header,
    data_key: Key,
    secrets: BTreeMap<String, String>,
}

impl Drop for Unlocked {
    fn drop(&mut self) {
        for secret in self.secrets.values_mut() {
            secret.zeroize();
        }
    }
}

pub struct Vault {
    path: PathBuf,
    params: KdfParams,
    state: Mutex<Option<Unlocked>>,
}

impl Vault {
    pub fn new(path: impl Into<PathBuf>) -> Self {
        Self::with_params(path, KdfParams::default())
    }

    pub fn with_params(path: impl Into<PathBuf>, params: KdfParams) -> Self {
        Self {
            path: path.into(),
            params,
            state: Mutex::new(None),
        }
    }

    pub fn exists(&self) -> bool {
        self.path.is_file()
    }

    pub fn is_unlocked(&self) -> bool {
        self.state().is_some()
    }

    /// Creates the vault, leaves it unlocked and returns the recovery key. Show it once.
    pub fn create(&self, password: &str) -> Result<String, VaultError> {
        if self.exists() {
            return Err(VaultError::AlreadyExists);
        }
        let data_key = random_key()?;
        let recovery = random_key()?;
        let salt = random_array::<SALT_LEN>()?;
        let header = new_header(self.params, salt, password, &data_key, &recovery)?;
        let unlocked = Unlocked {
            header,
            data_key,
            secrets: BTreeMap::new(),
        };
        self.write(&unlocked)?;
        *self.state() = Some(unlocked);
        Ok(encode_recovery(&recovery))
    }

    pub fn unlock(&self, password: &str) -> Result<(), VaultError> {
        let bytes = self.read()?;
        let header = parse_header(&bytes)?;
        let kek = derive_key(password, &header.salt, header.params)?;
        let data_key = unwrap_key(&kek, &header.pw_wrap, &bytes[..PARAMS_END])?;
        self.open(bytes, header, data_key)
    }

    pub fn unlock_with_recovery(&self, recovery_key: &str) -> Result<(), VaultError> {
        let bytes = self.read()?;
        let header = parse_header(&bytes)?;
        let recovery = decode_recovery(recovery_key).ok_or(VaultError::WrongSecret)?;
        let data_key = unwrap_key(&recovery, &header.rec_wrap, &bytes[..PARAMS_END])?;
        self.open(bytes, header, data_key)
    }

    pub fn lock(&self) {
        *self.state() = None;
    }

    pub fn get(&self, account: &str) -> Result<Option<String>, VaultError> {
        let guard = self.state();
        let unlocked = guard.as_ref().ok_or(VaultError::Locked)?;
        Ok(unlocked.secrets.get(account).cloned())
    }

    pub fn set(&self, account: &str, secret: &str) -> Result<(), VaultError> {
        self.change(|secrets| {
            secrets.insert(account.to_owned(), secret.to_owned());
        })
    }

    pub fn delete(&self, account: &str) -> Result<(), VaultError> {
        self.change(|secrets| {
            if let Some(mut old) = secrets.remove(account) {
                old.zeroize();
            }
        })
    }

    /// Needs an unlocked vault (after the password or the recovery key). Keeps the recovery key.
    pub fn change_password(&self, new_password: &str) -> Result<(), VaultError> {
        self.mutate(|u| {
            let salt = random_array::<SALT_LEN>()?;
            let kek = derive_key(new_password, &salt, u.header.params)?;
            u.header.pw_wrap = wrap_key(&kek, &u.data_key, &params_bytes(u.header.params))?;
            u.header.salt = salt;
            Ok(())
        })
    }

    /// Replaces the recovery key and returns the new one. Show it once.
    pub fn new_recovery_key(&self) -> Result<String, VaultError> {
        self.mutate(|u| {
            let recovery = random_key()?;
            u.header.rec_wrap = wrap_key(&recovery, &u.data_key, &params_bytes(u.header.params))?;
            Ok(encode_recovery(&recovery))
        })
    }

    /// Deletes the vault file and every secret in it.
    pub fn reset(&self) -> Result<(), VaultError> {
        self.lock();
        match fs::remove_file(&self.path) {
            Ok(()) => Ok(()),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
            Err(e) => Err(VaultError::Io(e.to_string())),
        }
    }

    fn state(&self) -> MutexGuard<'_, Option<Unlocked>> {
        self.state.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn read(&self) -> Result<Vec<u8>, VaultError> {
        match fs::read(&self.path) {
            Ok(bytes) => Ok(bytes),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Err(VaultError::NotCreated),
            Err(e) => Err(VaultError::Io(e.to_string())),
        }
    }

    fn open(&self, bytes: Vec<u8>, header: Header, data_key: Key) -> Result<(), VaultError> {
        let secrets = decrypt_secrets(&bytes, &data_key)?;
        *self.state() = Some(Unlocked {
            header,
            data_key,
            secrets,
        });
        Ok(())
    }

    fn change(&self, edit: impl FnOnce(&mut BTreeMap<String, String>)) -> Result<(), VaultError> {
        self.mutate(|u| {
            edit(&mut u.secrets);
            Ok(())
        })
    }

    /// Edits a copy, writes it to disk, and only then replaces the open vault: a failed write
    /// leaves both the file and the memory as they were.
    fn mutate<T>(
        &self,
        edit: impl FnOnce(&mut Unlocked) -> Result<T, VaultError>,
    ) -> Result<T, VaultError> {
        let mut guard = self.state();
        let current = guard.as_ref().ok_or(VaultError::Locked)?;
        let mut next = Unlocked {
            header: current.header.clone(),
            data_key: Zeroizing::new(*current.data_key),
            secrets: current.secrets.clone(),
        };
        let out = edit(&mut next)?;
        self.write(&next)?;
        *guard = Some(next);
        Ok(out)
    }

    fn write(&self, unlocked: &Unlocked) -> Result<(), VaultError> {
        let bytes = encode_file(unlocked)?;
        write_atomic(&self.path, &bytes)
    }
}

fn params_bytes(p: KdfParams) -> Vec<u8> {
    let mut out = Vec::with_capacity(PARAMS_END);
    out.extend_from_slice(MAGIC);
    out.push(VERSION);
    out.extend_from_slice(&p.memory_kib.to_be_bytes());
    out.extend_from_slice(&p.iterations.to_be_bytes());
    out.extend_from_slice(&p.lanes.to_be_bytes());
    out
}

fn random_array<const N: usize>() -> Result<[u8; N], VaultError> {
    let mut out = [0u8; N];
    getrandom::fill(&mut out).map_err(|_| VaultError::Io("no random numbers".to_owned()))?;
    Ok(out)
}

fn random_key() -> Result<Key, VaultError> {
    Ok(Zeroizing::new(random_array::<KEY_LEN>()?))
}

fn derive_key(password: &str, salt: &[u8], p: KdfParams) -> Result<Key, VaultError> {
    // A damaged header must not make us burn minutes of CPU or gigabytes of memory.
    if p.memory_kib > MAX_MEMORY_KIB || p.iterations > MAX_ITERATIONS || p.lanes > MAX_LANES {
        return Err(VaultError::Corrupt);
    }
    let params = Params::new(p.memory_kib, p.iterations, p.lanes, Some(KEY_LEN))
        .map_err(|_| VaultError::Corrupt)?;
    let mut out = Zeroizing::new([0u8; KEY_LEN]);
    Argon2::new(Algorithm::Argon2id, Version::V0x13, params)
        .hash_password_into(password.as_bytes(), salt, out.as_mut())
        .map_err(|_| VaultError::Corrupt)?;
    Ok(out)
}

fn cipher(key: &Key) -> XChaCha20Poly1305 {
    XChaCha20Poly1305::new_from_slice(key.as_ref()).expect("the key is 32 bytes")
}

fn wrap_key(kek: &Key, data_key: &Key, aad: &[u8]) -> Result<Wrap, VaultError> {
    let nonce = random_array::<NONCE_LEN>()?;
    let ct = cipher(kek)
        .encrypt(
            &XNonce::from(nonce),
            Payload {
                msg: data_key.as_ref(),
                aad,
            },
        )
        .map_err(|_| VaultError::Corrupt)?;
    let ct: [u8; WRAP_LEN] = ct.try_into().map_err(|_| VaultError::Corrupt)?;
    Ok(Wrap { nonce, ct })
}

fn unwrap_key(kek: &Key, wrap: &Wrap, aad: &[u8]) -> Result<Key, VaultError> {
    let plain = cipher(kek)
        .decrypt(&XNonce::from(wrap.nonce), Payload { msg: &wrap.ct, aad })
        .map_err(|_| VaultError::WrongSecret)?;
    let plain = Zeroizing::new(plain);
    let key: [u8; KEY_LEN] = plain
        .as_slice()
        .try_into()
        .map_err(|_| VaultError::Corrupt)?;
    Ok(Zeroizing::new(key))
}

fn new_header(
    params: KdfParams,
    salt: [u8; SALT_LEN],
    password: &str,
    data_key: &Key,
    recovery: &Key,
) -> Result<Header, VaultError> {
    let kek = derive_key(password, &salt, params)?;
    let aad = params_bytes(params);
    let pw_wrap = wrap_key(&kek, data_key, &aad)?;
    let rec_wrap = wrap_key(recovery, data_key, &aad)?;
    Ok(Header {
        params,
        salt,
        pw_wrap,
        rec_wrap,
    })
}

fn parse_header(bytes: &[u8]) -> Result<Header, VaultError> {
    if bytes.len() < HEADER_LEN + 16 || &bytes[..4] != MAGIC || bytes[4] != VERSION {
        return Err(VaultError::Corrupt);
    }
    let u32_at = |at: usize| u32::from_be_bytes(bytes[at..at + 4].try_into().expect("4 bytes"));
    let params = KdfParams {
        memory_kib: u32_at(5),
        iterations: u32_at(9),
        lanes: u32_at(13),
    };
    let wrap_at = |at: usize| Wrap {
        nonce: bytes[at..at + NONCE_LEN].try_into().expect("24 bytes"),
        ct: bytes[at + NONCE_LEN..at + NONCE_LEN + WRAP_LEN]
            .try_into()
            .expect("48 bytes"),
    };
    Ok(Header {
        params,
        salt: bytes[PARAMS_END..SALT_END].try_into().expect("16 bytes"),
        pw_wrap: wrap_at(SALT_END),
        rec_wrap: wrap_at(PW_WRAP_END),
    })
}

fn encode_file(unlocked: &Unlocked) -> Result<Vec<u8>, VaultError> {
    let h = &unlocked.header;
    let mut out = params_bytes(h.params);
    out.extend_from_slice(&h.salt);
    out.extend_from_slice(&h.pw_wrap.nonce);
    out.extend_from_slice(&h.pw_wrap.ct);
    out.extend_from_slice(&h.rec_wrap.nonce);
    out.extend_from_slice(&h.rec_wrap.ct);
    let nonce = random_array::<NONCE_LEN>()?;
    out.extend_from_slice(&nonce);
    let plain =
        Zeroizing::new(serde_json::to_vec(&unlocked.secrets).map_err(|_| VaultError::Corrupt)?);
    // The data is authenticated together with every header byte, including its own nonce.
    let ct = cipher(&unlocked.data_key)
        .encrypt(
            &XNonce::from(nonce),
            Payload {
                msg: plain.as_slice(),
                aad: &out[..HEADER_LEN - NONCE_LEN],
            },
        )
        .map_err(|_| VaultError::Corrupt)?;
    out.extend_from_slice(&ct);
    Ok(out)
}

fn decrypt_secrets(bytes: &[u8], data_key: &Key) -> Result<BTreeMap<String, String>, VaultError> {
    let nonce: [u8; NONCE_LEN] = bytes[REC_WRAP_END..HEADER_LEN]
        .try_into()
        .map_err(|_| VaultError::Corrupt)?;
    let plain = cipher(data_key)
        .decrypt(
            &XNonce::from(nonce),
            Payload {
                msg: &bytes[HEADER_LEN..],
                aad: &bytes[..REC_WRAP_END],
            },
        )
        .map_err(|_| VaultError::Corrupt)?;
    let plain = Zeroizing::new(plain);
    serde_json::from_slice(plain.as_slice()).map_err(|_| VaultError::Corrupt)
}

fn write_atomic(path: &Path, bytes: &[u8]) -> Result<(), VaultError> {
    let io = |e: std::io::Error| VaultError::Io(e.to_string());
    let tmp = path.with_extension("tmp");
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir).map_err(io)?;
    }
    let mut file = fs::File::create(&tmp).map_err(io)?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        file.set_permissions(fs::Permissions::from_mode(0o600))
            .map_err(io)?;
    }
    file.write_all(bytes).map_err(io)?;
    file.sync_all().map_err(io)?;
    drop(file);
    fs::rename(&tmp, path).map_err(io)?;
    #[cfg(unix)]
    if let Some(dir) = path.parent()
        && let Ok(dir) = fs::File::open(dir)
    {
        let _ = dir.sync_all();
    }
    Ok(())
}

/// 64 hex digits in groups of 8, for example `A1B2C3D4-…`.
fn encode_recovery(key: &Key) -> String {
    let hex: String = key.iter().map(|b| format!("{b:02X}")).collect();
    hex.as_bytes()
        .chunks(8)
        .map(|c| std::str::from_utf8(c).expect("hex is ascii"))
        .collect::<Vec<_>>()
        .join("-")
}

fn decode_recovery(text: &str) -> Option<Key> {
    let hex: Vec<u8> = text
        .bytes()
        .filter(|b| !b.is_ascii_whitespace() && *b != b'-')
        .collect();
    if hex.len() != KEY_LEN * 2 {
        return None;
    }
    let mut key = Zeroizing::new([0u8; KEY_LEN]);
    for (i, pair) in hex.chunks(2).enumerate() {
        let hi = (pair[0] as char).to_digit(16)?;
        let lo = (pair[1] as char).to_digit(16)?;
        key[i] = (hi * 16 + lo) as u8;
    }
    Some(key)
}

#[cfg(test)]
#[allow(non_snake_case)]
mod tests {
    use super::*;

    const CHEAP: KdfParams = KdfParams {
        memory_kib: 8,
        iterations: 1,
        lanes: 1,
    };

    fn vault_in(dir: &tempfile::TempDir) -> Vault {
        Vault::with_params(dir.path().join("vault.bin"), CHEAP)
    }

    fn created() -> (tempfile::TempDir, Vault, String) {
        let dir = tempfile::tempdir().unwrap();
        let vault = vault_in(&dir);
        let recovery = vault.create("correct horse").unwrap();
        vault.set("openai", "sk-secret-value").unwrap();
        vault.lock();
        (dir, vault, recovery)
    }

    #[test]
    fn E22_C1_the_right_password_opens_the_vault_and_a_wrong_one_does_not() {
        let (_dir, vault, _) = created();
        assert_eq!(vault.unlock("wrong"), Err(VaultError::WrongSecret));
        assert!(!vault.is_unlocked());
        vault.unlock("correct horse").unwrap();
        assert_eq!(
            vault.get("openai").unwrap().as_deref(),
            Some("sk-secret-value")
        );
        vault.delete("openai").unwrap();
        assert_eq!(vault.get("openai").unwrap(), None);
    }

    #[test]
    fn E22_C2_the_recovery_key_opens_the_vault_and_sets_a_new_password() {
        let (dir, vault, recovery) = created();
        assert_eq!(
            vault.unlock_with_recovery("not a key"),
            Err(VaultError::WrongSecret)
        );
        vault.unlock_with_recovery(&recovery).unwrap();
        assert_eq!(
            vault.get("openai").unwrap().as_deref(),
            Some("sk-secret-value")
        );
        vault.change_password("new password").unwrap();
        vault.lock();
        let again = vault_in(&dir);
        assert_eq!(again.unlock("correct horse"), Err(VaultError::WrongSecret));
        again.unlock("new password").unwrap();
        assert_eq!(
            again.get("openai").unwrap().as_deref(),
            Some("sk-secret-value")
        );
    }

    #[test]
    fn E22_C3_the_file_holds_no_secret_and_no_account_name_in_plain_text() {
        let (dir, _vault, recovery) = created();
        let bytes = fs::read(dir.path().join("vault.bin")).unwrap();
        let has = |needle: &str| bytes.windows(needle.len()).any(|w| w == needle.as_bytes());
        assert!(!has("sk-secret-value"));
        assert!(!has("openai"));
        assert!(!has("correct horse"));
        assert!(!has(&recovery));
    }

    #[test]
    fn E22_C4_one_flipped_byte_anywhere_gives_an_error() {
        let (dir, vault, recovery) = created();
        let path = dir.path().join("vault.bin");
        let good = fs::read(&path).unwrap();
        for at in 0..good.len() {
            let mut bad = good.clone();
            bad[at] ^= 0x01;
            fs::write(&path, &bad).unwrap();
            assert!(
                vault.unlock("correct horse").is_err(),
                "byte {at} (password)"
            );
            assert!(
                vault.unlock_with_recovery(&recovery).is_err(),
                "byte {at} (recovery)"
            );
            assert!(!vault.is_unlocked());
        }
        fs::write(&path, &good[..good.len() - 1]).unwrap();
        assert!(vault.unlock("correct horse").is_err());
        fs::write(&path, b"").unwrap();
        assert_eq!(vault.unlock("correct horse"), Err(VaultError::Corrupt));
    }

    #[test]
    fn E22_C5_a_write_that_stops_halfway_leaves_the_old_vault_readable() {
        let (dir, vault, _) = created();
        // A half-written temp file next to the vault, as after a crash before the rename.
        fs::write(dir.path().join("vault.tmp"), b"half").unwrap();
        vault.unlock("correct horse").unwrap();
        assert_eq!(
            vault.get("openai").unwrap().as_deref(),
            Some("sk-secret-value")
        );
        // A failed write (the target is a directory) leaves the open vault as it was.
        let broken = Vault::with_params(dir.path().join("dir"), CHEAP);
        fs::create_dir(dir.path().join("dir")).unwrap();
        assert!(broken.create("pw").is_err());
        // A later full write replaces the leftover and the file stays valid.
        vault.set("claude", "sk-two").unwrap();
        vault.lock();
        vault.unlock("correct horse").unwrap();
        assert_eq!(vault.get("claude").unwrap().as_deref(), Some("sk-two"));
        assert_eq!(
            vault.get("openai").unwrap().as_deref(),
            Some("sk-secret-value")
        );
    }

    #[test]
    fn E22_C6_a_locked_vault_says_it_is_locked() {
        let (_dir, vault, _) = created();
        assert_eq!(vault.get("openai"), Err(VaultError::Locked));
        assert_eq!(vault.set("a", "b"), Err(VaultError::Locked));
        assert_eq!(vault.delete("openai"), Err(VaultError::Locked));
        assert_eq!(VaultError::Locked.to_string(), "vault is locked");
    }

    #[test]
    fn a_new_recovery_key_replaces_the_old_one_and_reset_removes_the_file() {
        let (dir, vault, old) = created();
        vault.unlock("correct horse").unwrap();
        let new = vault.new_recovery_key().unwrap();
        vault.lock();
        assert_eq!(
            vault.unlock_with_recovery(&old),
            Err(VaultError::WrongSecret)
        );
        vault.unlock_with_recovery(&new).unwrap();
        assert_eq!(vault.create("x"), Err(VaultError::AlreadyExists));
        vault.reset().unwrap();
        assert!(!vault.exists() && !vault.is_unlocked());
        assert_eq!(vault_in(&dir).unlock("x"), Err(VaultError::NotCreated));
    }
}
