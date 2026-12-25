//! Files attached to a chat: what kind a file is (decided by its content), the size limit, and the
//! copies kept in the app data folder, one folder per chat.

use std::path::{Path, PathBuf};

use crate::db::{Attachment, Store};

/// The largest file that can be attached.
pub const MAX_BYTES: usize = 20 * 1024 * 1024;

/// What a file is, decided by its bytes. The extension is only used to tell a code file from
/// nothing at all, never to believe a claim about the content.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Kind {
    Image,
    Pdf,
    Docx,
    Xlsx,
    Text,
}

impl Kind {
    pub fn as_str(self) -> &'static str {
        match self {
            Kind::Image => "image",
            Kind::Pdf => "pdf",
            Kind::Docx => "docx",
            Kind::Xlsx => "xlsx",
            Kind::Text => "text",
        }
    }
}

fn contains(haystack: &[u8], needle: &[u8]) -> bool {
    haystack
        .windows(needle.len())
        .any(|window| window == needle)
}

/// The kind of a file by its content, or the reason it is not supported.
pub fn detect_kind(bytes: &[u8]) -> Result<Kind, String> {
    if bytes.is_empty() {
        return Err("the file is empty".to_owned());
    }
    if bytes.starts_with(b"\x89PNG\r\n\x1a\n")
        || bytes.starts_with(&[0xFF, 0xD8, 0xFF])
        || bytes.starts_with(b"GIF87a")
        || bytes.starts_with(b"GIF89a")
        || (bytes.len() > 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP")
    {
        return Ok(Kind::Image);
    }
    if bytes.starts_with(b"%PDF-") {
        return Ok(Kind::Pdf);
    }
    if bytes.starts_with(b"PK\x03\x04") {
        // an Office file is a zip archive; the names inside tell Word from Excel
        if contains(bytes, b"word/document.xml") {
            return Ok(Kind::Docx);
        }
        if contains(bytes, b"xl/workbook.xml") {
            return Ok(Kind::Xlsx);
        }
        return Err("this archive is not a Word or Excel document".to_owned());
    }
    if bytes.starts_with(&[0xD0, 0xCF, 0x11, 0xE0]) {
        return Err(
            "old Word and Excel files (.doc, .xls) are not supported; save them as .docx or .xlsx"
                .to_owned(),
        );
    }
    let head = &bytes[..bytes.len().min(8192)];
    if head.contains(&0) || std::str::from_utf8(bytes).is_err() {
        return Err("this kind of file is not supported".to_owned());
    }
    Ok(Kind::Text)
}

/// Where the copy of an attachment lives.
fn file_path(root: &Path, chat_id: &str, id: &str) -> PathBuf {
    root.join(chat_id).join(id)
}

/// The name without any folder part, so a name can never point outside the chat's folder.
fn clean_name(name: &str) -> String {
    let last = name.rsplit(['/', '\\']).next().unwrap_or("").trim();
    if last.is_empty() {
        "file".to_owned()
    } else {
        last.chars().take(200).collect()
    }
}

/// Checks a file, copies it under the chat and records it. A refused file leaves nothing behind.
pub fn attach(
    store: &Store,
    root: &Path,
    chat_id: &str,
    name: &str,
    bytes: &[u8],
) -> Result<Attachment, String> {
    let name = clean_name(name);
    if bytes.len() > MAX_BYTES {
        return Err(format!(
            "{name} is too big: the limit is {} MB",
            MAX_BYTES / (1024 * 1024)
        ));
    }
    let kind = detect_kind(bytes).map_err(|reason| format!("{name}: {reason}"))?;
    let attachment = store
        .add_attachment(chat_id, &name, kind.as_str(), bytes.len() as i64)
        .map_err(|error| error.to_string())?;
    let path = file_path(root, chat_id, &attachment.id);
    let saved = path
        .parent()
        .map_or(Ok(()), std::fs::create_dir_all)
        .and_then(|()| std::fs::write(&path, bytes));
    if let Err(error) = saved {
        let _ = store.delete_attachment(&attachment.id);
        return Err(format!("{name} could not be saved: {error}"));
    }
    Ok(attachment)
}

/// The bytes of an attached file (the readers of E13-T02 use it; until then only tests do).
#[cfg(test)]
pub fn read_file(root: &Path, attachment: &Attachment) -> std::io::Result<Vec<u8>> {
    std::fs::read(file_path(root, &attachment.chat_id, &attachment.id))
}

/// Removes one attachment: its record and its copy.
pub fn remove(store: &Store, root: &Path, id: &str) -> Result<(), String> {
    if let Some(attachment) = store
        .get_attachment(id)
        .map_err(|error| error.to_string())?
    {
        let _ = std::fs::remove_file(file_path(root, &attachment.chat_id, &attachment.id));
        store
            .delete_attachment(id)
            .map_err(|error| error.to_string())?;
    }
    Ok(())
}

/// Removes every copy of a chat (its records go with the chat).
pub fn remove_chat_files(root: &Path, chat_id: &str) {
    let _ = std::fs::remove_dir_all(root.join(chat_id));
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_root(name: &str) -> PathBuf {
        let root = std::env::temp_dir().join(format!("mgd-attach-{name}-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&root).unwrap();
        root
    }

    #[test]
    #[allow(non_snake_case)]
    fn E13_C4_the_kind_comes_from_the_content_not_the_name() {
        assert_eq!(detect_kind(b"%PDF-1.7 ...").unwrap(), Kind::Pdf);
        assert_eq!(detect_kind(b"\x89PNG\r\n\x1a\n....").unwrap(), Kind::Image);
        assert_eq!(detect_kind(b"hello, world\n").unwrap(), Kind::Text);
        assert_eq!(
            detect_kind(b"PK\x03\x04 word/document.xml").unwrap(),
            Kind::Docx
        );
        assert_eq!(
            detect_kind(b"PK\x03\x04 xl/workbook.xml").unwrap(),
            Kind::Xlsx
        );
        assert!(detect_kind(b"PK\x03\x04 other.bin").is_err());
        assert!(detect_kind(&[0, 1, 2, 3, 0xff]).is_err());
        assert!(detect_kind(b"").is_err());
        assert!(
            detect_kind(&[0xD0, 0xCF, 0x11, 0xE0, 1])
                .unwrap_err()
                .contains(".docx")
        );
    }

    #[test]
    #[allow(non_snake_case)]
    fn E13_C2_a_file_is_copied_under_its_chat_and_goes_when_the_chat_goes() {
        let store = Store::open_in_memory().unwrap();
        let root = temp_root("copy");
        let chat = store.create_chat("Chat", None, "").unwrap();

        let attachment = attach(&store, &root, &chat.id, "../notes.txt", b"hello").unwrap();
        assert_eq!(attachment.name, "notes.txt");
        assert_eq!(attachment.kind, "text");
        assert_eq!(read_file(&root, &attachment).unwrap(), b"hello");
        assert_eq!(store.list_attachments(&chat.id).unwrap().len(), 1);

        store.delete_chat(&chat.id).unwrap();
        remove_chat_files(&root, &chat.id);
        assert!(store.list_attachments(&chat.id).unwrap().is_empty());
        assert!(!root.join(&chat.id).exists());
        std::fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    #[allow(non_snake_case)]
    fn E13_C2_removing_an_attachment_removes_its_record_and_its_copy() {
        let store = Store::open_in_memory().unwrap();
        let root = temp_root("remove");
        let chat = store.create_chat("Chat", None, "").unwrap();
        let attachment = attach(&store, &root, &chat.id, "a.txt", b"a").unwrap();
        remove(&store, &root, &attachment.id).unwrap();
        assert!(store.list_attachments(&chat.id).unwrap().is_empty());
        assert!(read_file(&root, &attachment).is_err());
        std::fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    #[allow(non_snake_case)]
    fn E13_C3_a_file_that_is_too_big_or_unsupported_is_refused_with_the_reason_and_leaves_nothing()
    {
        let store = Store::open_in_memory().unwrap();
        let root = temp_root("refuse");
        let chat = store.create_chat("Chat", None, "").unwrap();

        let big = vec![b'a'; MAX_BYTES + 1];
        let too_big = attach(&store, &root, &chat.id, "big.txt", &big).unwrap_err();
        assert!(too_big.contains("too big") && too_big.contains("20 MB"));
        let binary = attach(&store, &root, &chat.id, "x.bin", &[0, 1, 2]).unwrap_err();
        assert!(binary.starts_with("x.bin:") && binary.contains("not supported"));
        assert!(store.list_attachments(&chat.id).unwrap().is_empty());

        // the next file still attaches
        attach(&store, &root, &chat.id, "ok.txt", b"ok").unwrap();
        assert_eq!(store.list_attachments(&chat.id).unwrap().len(), 1);
        std::fs::remove_dir_all(&root).unwrap();
    }
}
