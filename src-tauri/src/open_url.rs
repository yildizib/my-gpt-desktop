//! Opens a web address in the system browser on macOS, Linux and Windows.

use std::process::Command;

/// The program and arguments that open `url` on this system. The address is one argument and is
/// never given to a shell, so characters such as `&` or a space cannot start another command.
pub fn opener(url: &str) -> (&'static str, Vec<String>) {
    if cfg!(target_os = "windows") {
        (
            "rundll32",
            vec!["url.dll,FileProtocolHandler".to_owned(), url.to_owned()],
        )
    } else if cfg!(target_os = "macos") {
        ("open", vec!["--".to_owned(), url.to_owned()])
    } else {
        ("xdg-open", vec![url.to_owned()])
    }
}

/// Opens an http or https address in the system browser.
pub fn open_in_system_browser(url: &str) -> Result<(), String> {
    if !(url.starts_with("https://") || url.starts_with("http://"))
        || url.contains(char::is_whitespace)
    {
        return Err("Only web addresses can be opened.".to_owned());
    }
    let (program, arguments) = opener(url);
    Command::new(program)
        .args(arguments)
        .spawn()
        .map(|_| ())
        .map_err(|error| format!("could not open the browser: {error}"))
}

#[cfg(test)]
#[allow(non_snake_case)]
mod tests {
    use super::*;

    #[test]
    fn E11_C2_the_address_is_one_argument_and_not_given_to_a_shell() {
        let url = "https://example.com/a?b=1&c=2";
        let (program, arguments) = opener(url);
        assert!(["open", "xdg-open", "rundll32"].contains(&program));
        assert_eq!(
            arguments
                .iter()
                .filter(|argument| argument.as_str() == url)
                .count(),
            1
        );
        assert!(!["sh", "cmd", "bash", "powershell"].contains(&program));
    }

    #[test]
    fn E11_C2_only_web_addresses_and_none_with_spaces_are_opened() {
        for bad in [
            "file:///etc/passwd",
            "javascript:alert(1)",
            "https://a b",
            "",
        ] {
            assert!(open_in_system_browser(bad).is_err(), "{bad}");
        }
    }
}
