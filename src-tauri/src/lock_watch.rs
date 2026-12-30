//! Locks the vault when the screen locks or the computer sleeps.
//!
//! The rule is here and is tested with a fake source; the real sources of each system sit behind
//! the `LockSource` trait (`platform` below).

use std::sync::Arc;

/// Why the vault was locked.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LockReason {
    ScreenLocked,
    Sleep,
}

/// Something that reports screen locks and sleeps. `start` calls `on_event` from any thread.
pub trait LockSource {
    fn start(&self, on_event: Arc<dyn Fn(LockReason) + Send + Sync>);
}

/// Starts watching: every event locks the vault, then `notify` tells the window.
pub fn watch(
    source: &dyn LockSource,
    vault: Arc<vault::Vault>,
    notify: impl Fn(LockReason) + Send + Sync + 'static,
) {
    source.start(Arc::new(move |reason| {
        vault.lock();
        notify(reason);
    }));
}

/// The source of this system; it does nothing where no listener is written yet.
pub fn system_source() -> Box<dyn LockSource> {
    #[cfg(target_os = "macos")]
    return Box::new(platform::Macos);
    #[cfg(not(target_os = "macos"))]
    return Box::new(platform::Unsupported);
}

#[cfg(target_os = "macos")]
mod platform {
    use std::ptr::NonNull;
    use std::sync::Arc;

    use block2::RcBlock;
    use objc2_app_kit::NSWorkspace;
    use objc2_foundation::{NSDistributedNotificationCenter, NSNotification, NSString};

    use super::{LockReason, LockSource};

    pub struct Macos;

    impl LockSource for Macos {
        fn start(&self, on_event: Arc<dyn Fn(LockReason) + Send + Sync>) {
            let make = |reason: LockReason| {
                let on_event = Arc::clone(&on_event);
                RcBlock::new(move |_: NonNull<NSNotification>| on_event(reason))
            };
            let locked = make(LockReason::ScreenLocked);
            let sleep = make(LockReason::Sleep);
            // The observers must live as long as the app: the tokens are kept on purpose.
            unsafe {
                let center = NSDistributedNotificationCenter::defaultCenter();
                let name = NSString::from_str("com.apple.screenIsLocked");
                let token = center.addObserverForName_object_queue_usingBlock(
                    Some(&name),
                    None,
                    None,
                    &locked,
                );
                std::mem::forget(token);
                let center = NSWorkspace::sharedWorkspace().notificationCenter();
                let name = NSString::from_str("NSWorkspaceWillSleepNotification");
                let token = center.addObserverForName_object_queue_usingBlock(
                    Some(&name),
                    None,
                    None,
                    &sleep,
                );
                std::mem::forget(token);
            }
        }
    }
}

#[cfg(not(target_os = "macos"))]
mod platform {
    use std::sync::Arc;

    use super::{LockReason, LockSource};

    /// Windows and Linux have no listener yet: the vault locks only when the app asks.
    pub struct Unsupported;

    impl LockSource for Unsupported {
        fn start(&self, _on_event: Arc<dyn Fn(LockReason) + Send + Sync>) {}
    }
}

#[cfg(test)]
#[allow(non_snake_case)]
mod tests {
    use std::sync::Mutex;

    use super::*;

    type Callback = Arc<dyn Fn(LockReason) + Send + Sync>;

    /// Lets a test send events by hand.
    struct Fake(Mutex<Option<Callback>>);

    impl LockSource for Fake {
        fn start(&self, on_event: Arc<dyn Fn(LockReason) + Send + Sync>) {
            *self.0.lock().unwrap() = Some(on_event);
        }
    }

    fn open_vault() -> (tempfile::TempDir, Arc<vault::Vault>) {
        let dir = tempfile::tempdir().unwrap();
        let vault = Arc::new(vault::Vault::with_params(
            dir.path().join("vault.bin"),
            vault::KdfParams {
                memory_kib: 8,
                iterations: 1,
                lanes: 1,
            },
        ));
        vault.create("a long password").unwrap();
        (dir, vault)
    }

    fn lock_by(reason: LockReason) {
        let (_dir, vault) = open_vault();
        let fake = Fake(Mutex::new(None));
        let seen = Arc::new(Mutex::new(Vec::new()));
        let sink = Arc::clone(&seen);
        watch(&fake, Arc::clone(&vault), move |r| {
            sink.lock().unwrap().push(r)
        });

        assert!(vault.is_unlocked());
        let send = fake.0.lock().unwrap().clone().unwrap();
        send(reason);
        assert!(!vault.is_unlocked());
        assert_eq!(*seen.lock().unwrap(), vec![reason]);
        assert_eq!(vault.get("x"), Err(vault::VaultError::Locked));
    }

    #[test]
    fn E22_C10_a_screen_lock_locks_the_vault_and_tells_the_window() {
        lock_by(LockReason::ScreenLocked);
    }

    #[test]
    fn E22_C11_a_sleep_locks_the_vault_and_tells_the_window() {
        lock_by(LockReason::Sleep);
    }
}
