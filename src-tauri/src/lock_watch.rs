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
    #[cfg(target_os = "linux")]
    return Box::new(linux::Logind);
    #[cfg(windows)]
    return Box::new(windows_os::Session);
    #[cfg(not(any(target_os = "macos", target_os = "linux", windows)))]
    return Box::new(platform::Unsupported);
}

/// logind's `PrepareForSleep(start)` is sent before sleep (true) and after waking (false).
#[cfg_attr(not(any(target_os = "linux", test)), allow(dead_code))]
fn from_prepare_for_sleep(start: bool) -> Option<LockReason> {
    start.then_some(LockReason::Sleep)
}

/// Windows `WM_WTSSESSION_CHANGE` codes: only a lock counts.
#[cfg_attr(not(any(windows, test)), allow(dead_code))]
fn from_wts_session(code: usize) -> Option<LockReason> {
    const WTS_SESSION_LOCK: usize = 0x7;
    (code == WTS_SESSION_LOCK).then_some(LockReason::ScreenLocked)
}

/// Windows `WM_POWERBROADCAST` codes: only a suspend counts.
#[cfg_attr(not(any(windows, test)), allow(dead_code))]
fn from_power_broadcast(code: usize) -> Option<LockReason> {
    const PBT_APMSUSPEND: usize = 0x4;
    (code == PBT_APMSUSPEND).then_some(LockReason::Sleep)
}

#[cfg(target_os = "linux")]
mod linux {
    use std::sync::Arc;

    use futures_lite::StreamExt;
    use zbus::{Connection, Proxy};

    use super::{LockReason, LockSource, from_prepare_for_sleep};

    const DEST: &str = "org.freedesktop.login1";

    /// Listens on the system bus: logind's sleep signal and the session's lock signal.
    pub struct Logind;

    fn listen(
        on_event: Arc<dyn Fn(LockReason) + Send + Sync>,
        path: &'static str,
        interface: &'static str,
        signal: &'static str,
    ) {
        std::thread::spawn(move || {
            let run = async {
                let conn = Connection::system().await?;
                let proxy = Proxy::new(&conn, DEST, path, interface).await?;
                let mut signals = proxy.receive_signal(signal).await?;
                while let Some(message) = signals.next().await {
                    let reason = if signal == "Lock" {
                        Some(LockReason::ScreenLocked)
                    } else {
                        message
                            .body()
                            .deserialize::<bool>()
                            .ok()
                            .and_then(from_prepare_for_sleep)
                    };
                    if let Some(reason) = reason {
                        on_event(reason);
                    }
                }
                zbus::Result::Ok(())
            };
            // No logind (or no bus): the vault then locks only when the app asks.
            let _ = futures_lite::future::block_on(run);
        });
    }

    impl LockSource for Logind {
        fn start(&self, on_event: Arc<dyn Fn(LockReason) + Send + Sync>) {
            listen(
                Arc::clone(&on_event),
                "/org/freedesktop/login1",
                "org.freedesktop.login1.Manager",
                "PrepareForSleep",
            );
            // `auto` is logind's alias for the caller's own session.
            listen(
                on_event,
                "/org/freedesktop/login1/session/auto",
                "org.freedesktop.login1.Session",
                "Lock",
            );
        }
    }
}

#[cfg(windows)]
mod windows_os {
    use std::sync::{Arc, OnceLock};

    use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, WPARAM};
    use windows::Win32::System::LibraryLoader::GetModuleHandleW;
    use windows::Win32::System::RemoteDesktop::{
        NOTIFY_FOR_THIS_SESSION, WTSRegisterSessionNotification,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        CreateWindowExW, DefWindowProcW, DispatchMessageW, GetMessageW, MSG, RegisterClassW,
        WINDOW_EX_STYLE, WM_POWERBROADCAST, WM_WTSSESSION_CHANGE, WNDCLASSW, WS_OVERLAPPED,
    };
    use windows::core::w;

    use super::{LockReason, LockSource, from_power_broadcast, from_wts_session};

    type Callback = Arc<dyn Fn(LockReason) + Send + Sync>;

    static CALLBACK: OnceLock<Callback> = OnceLock::new();

    /// A hidden window that receives session and power messages.
    pub struct Session;

    unsafe extern "system" fn window_proc(
        hwnd: HWND,
        message: u32,
        wparam: WPARAM,
        lparam: LPARAM,
    ) -> LRESULT {
        let reason = match message {
            WM_WTSSESSION_CHANGE => from_wts_session(wparam.0),
            WM_POWERBROADCAST => from_power_broadcast(wparam.0),
            _ => None,
        };
        if let (Some(reason), Some(on_event)) = (reason, CALLBACK.get()) {
            on_event(reason);
        }
        unsafe { DefWindowProcW(hwnd, message, wparam, lparam) }
    }

    fn run() -> windows::core::Result<()> {
        unsafe {
            let instance = GetModuleHandleW(None)?;
            let class = WNDCLASSW {
                lpfnWndProc: Some(window_proc),
                hInstance: instance.into(),
                lpszClassName: w!("MyGptVaultLockWatch"),
                ..Default::default()
            };
            RegisterClassW(&class);
            // A top-level window that is never shown: message-only windows get no broadcasts.
            let hwnd = CreateWindowExW(
                WINDOW_EX_STYLE::default(),
                class.lpszClassName,
                w!(""),
                WS_OVERLAPPED,
                0,
                0,
                0,
                0,
                None,
                None,
                Some(instance.into()),
                None,
            )?;
            WTSRegisterSessionNotification(hwnd, NOTIFY_FOR_THIS_SESSION)?;
            let mut message = MSG::default();
            while GetMessageW(&mut message, None, 0, 0).as_bool() {
                DispatchMessageW(&message);
            }
        }
        Ok(())
    }

    impl LockSource for Session {
        fn start(&self, on_event: Callback) {
            if CALLBACK.set(on_event).is_ok() {
                std::thread::spawn(|| {
                    let _ = run();
                });
            }
        }
    }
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

#[cfg(not(any(target_os = "macos", target_os = "linux", windows)))]
mod platform {
    use std::sync::Arc;

    use super::{LockReason, LockSource};

    /// This system has no listener: the vault locks only when the app asks.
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

    #[test]
    fn E22_C19_logind_sleep_signal_means_sleep_and_waking_means_nothing() {
        assert_eq!(from_prepare_for_sleep(true), Some(LockReason::Sleep));
        assert_eq!(from_prepare_for_sleep(false), None);
    }

    #[test]
    fn E22_C20_windows_session_lock_and_suspend_are_the_only_codes_that_lock() {
        assert_eq!(from_wts_session(0x7), Some(LockReason::ScreenLocked));
        assert_eq!(from_wts_session(0x8), None); // unlock
        assert_eq!(from_power_broadcast(0x4), Some(LockReason::Sleep));
        assert_eq!(from_power_broadcast(0x7), None); // resume
    }
}
