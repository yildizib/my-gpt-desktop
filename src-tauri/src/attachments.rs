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
            "old Word and Excel files (.doc, .xls) and password-protected Office files are not supported; save an old file as .docx or .xlsx, and remove the password first"
                .to_owned(),
        );
    }
    if decode_text(bytes).is_none() {
        return Err("this kind of file is not supported".to_owned());
    }
    Ok(Kind::Text)
}

/// The text of a file in any common encoding (UTF-8, UTF-16 with a mark, or the legacy encoding
/// the content looks like), or `None` when the bytes are binary data and not text.
pub fn decode_text(bytes: &[u8]) -> Option<String> {
    let (encoding, body) = match encoding_rs::Encoding::for_bom(bytes) {
        Some((encoding, length)) => (encoding, &bytes[length..]),
        None => {
            let head = &bytes[..bytes.len().min(8192)];
            if head.contains(&0) {
                return None;
            }
            if std::str::from_utf8(bytes).is_ok() {
                (encoding_rs::UTF_8, bytes)
            } else {
                let mut detector =
                    chardetng::EncodingDetector::new(chardetng::Iso2022JpDetection::Deny);
                detector.feed(bytes, true);
                (detector.guess(None, chardetng::Utf8Detection::Allow), bytes)
            }
        }
    };
    let (text, _, _) = encoding.decode(body);
    // data that merely decodes is not text: it must not be full of control characters
    let total = text.chars().count().max(1);
    let controls = text
        .chars()
        .filter(|c| c.is_control() && !matches!(c, '\n' | '\r' | '\t'))
        .count();
    (controls * 50 <= total).then(|| text.into_owned())
}

/// The longest text of one file that goes to the model.
pub const MAX_TEXT_CHARS: usize = 100_000;

/// The text of an attached file for the model.
#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExtractedText {
    pub text: String,
    /// The file was longer than the limit and was cut.
    pub cut: bool,
    /// Set when the file has no text to read (a scanned PDF): the check says it could not be checked.
    pub note: Option<String>,
}

/// Cuts a text at the limit and says so inside the text.
pub fn limit_text(text: String) -> ExtractedText {
    if text.chars().count() <= MAX_TEXT_CHARS {
        return ExtractedText {
            text,
            cut: false,
            note: None,
        };
    }
    let mut kept: String = text.chars().take(MAX_TEXT_CHARS).collect();
    kept.push_str(&format!(
        "\n[The file was cut here: only the first {MAX_TEXT_CHARS} characters are included.]"
    ));
    ExtractedText {
        text: kept,
        cut: true,
        note: None,
    }
}

/// The text of a PDF, page by page in order, each page marked. A PDF with no text at all (a scan)
/// comes back with a note; a password-protected or damaged one is refused with the reason.
pub fn read_pdf(bytes: &[u8]) -> Result<ExtractedText, String> {
    extract_pdf(bytes)
}

fn extract_pdf(bytes: &[u8]) -> Result<ExtractedText, String> {
    // a damaged file can make the reader panic; that is a refusal, not a crash
    let pages = std::panic::catch_unwind(|| pdf_extract::extract_text_from_mem_by_pages(bytes))
        .map_err(|_| "this PDF is damaged and cannot be read".to_owned())?
        .map_err(|error| {
            let reason = error.to_string();
            let lower = reason.to_lowercase();
            if lower.contains("encrypt") || lower.contains("password") {
                "this PDF is password protected".to_owned()
            } else {
                format!("this PDF cannot be read ({reason})")
            }
        })?;
    if pages.iter().all(|page| page.trim().is_empty()) {
        return Ok(ExtractedText {
            text: "[No text could be read from this PDF: it looks scanned.]".to_owned(),
            cut: false,
            note: Some(
                "This PDF has no text (it looks scanned), so it could not be checked; OCR is not part of this version."
                    .to_owned(),
            ),
        });
    }
    let text = pages
        .iter()
        .enumerate()
        .map(|(index, page)| format!("--- Page {} ---\n{}", index + 1, page.trim()))
        .collect::<Vec<_>>()
        .join("\n\n");
    Ok(limit_text(text))
}

/// An image for the model: its type and its bytes as base64.
#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize)]
pub struct ImageData {
    pub mime: String,
    pub data: String,
}

/// The type of an image by its content.
fn image_mime(bytes: &[u8]) -> &'static str {
    if bytes.starts_with(&[0xFF, 0xD8, 0xFF]) {
        "image/jpeg"
    } else if bytes.starts_with(b"GIF8") {
        "image/gif"
    } else if bytes.starts_with(b"RIFF") {
        "image/webp"
    } else {
        "image/png"
    }
}

/// Reads an attached image for the model.
pub fn read_image(root: &Path, attachment: &Attachment) -> Result<ImageData, String> {
    use base64::Engine as _;
    if attachment.kind != "image" {
        return Err(format!("{} is not an image", attachment.name));
    }
    let bytes = read_file(root, attachment)
        .map_err(|error| format!("{} could not be read: {error}", attachment.name))?;
    Ok(ImageData {
        mime: image_mime(&bytes).to_owned(),
        data: base64::engine::general_purpose::STANDARD.encode(&bytes),
    })
}

/// Reads the text of an attachment of a kind that has a reader.
pub fn extract_text(root: &Path, attachment: &Attachment) -> Result<ExtractedText, String> {
    let bytes = read_file(root, attachment)
        .map_err(|error| format!("{} could not be read: {error}", attachment.name))?;
    match attachment.kind.as_str() {
        "text" => decode_text(&bytes)
            .map(limit_text)
            .ok_or_else(|| format!("{}: this kind of file is not supported", attachment.name)),
        "docx" => crate::office::docx_text(&bytes)
            .map(limit_text)
            .map_err(|reason| format!("{}: {reason}", attachment.name)),
        "xlsx" => crate::office::xlsx_text(&bytes)
            .map(limit_text)
            .map_err(|reason| format!("{}: {reason}", attachment.name)),
        "pdf" => extract_pdf(&bytes).map_err(|reason| format!("{}: {reason}", attachment.name)),
        other => Err(format!(
            "{}: a {other} file cannot be read yet",
            attachment.name
        )),
    }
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

/// The bytes of an attached file.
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
        assert!(detect_kind(&[1, 2, 3, 4, 5, 6, 7, 8, 9, 0x80, 0x81, 0xfe]).is_err());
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

    #[test]
    #[allow(non_snake_case)]
    fn E13_C5_text_in_common_encodings_is_read_as_text() {
        assert_eq!(
            decode_text("héllo wörld ✓\n".as_bytes()).unwrap(),
            "héllo wörld ✓\n"
        );
        // UTF-8 with a byte order mark
        assert_eq!(decode_text(b"\xEF\xBB\xBFabc").unwrap(), "abc");
        // UTF-16 little endian with a mark
        assert_eq!(decode_text(b"\xFF\xFEa\x00b\x00").unwrap(), "ab");
        // a Turkish text in Windows-1254 (ş = 0xFE, ı = 0xFD)
        let latin = b"Merhaba d\xFCnya, \xFEu \xFDs\xFD\xFDk g\xFCn\xFC.";
        let text = decode_text(latin).unwrap();
        assert!(text.contains("dünya") && text.contains("şu"));
    }

    #[test]
    #[allow(non_snake_case)]
    fn E13_C6_a_binary_file_with_a_text_name_is_refused() {
        let store = Store::open_in_memory().unwrap();
        let root = temp_root("binary");
        let chat = store.create_chat("Chat", None, "").unwrap();
        let reason = attach(
            &store,
            &root,
            &chat.id,
            "data.txt",
            &[0, 159, 146, 150, 0, 1],
        )
        .unwrap_err();
        assert!(reason.contains("not supported"));
        assert!(store.list_attachments(&chat.id).unwrap().is_empty());
        std::fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    #[allow(non_snake_case)]
    fn E13_C7_a_long_file_is_cut_at_the_limit_and_says_so() {
        let short = limit_text("abc".to_owned());
        assert!(!short.cut && short.text == "abc");
        let long = limit_text("é".repeat(MAX_TEXT_CHARS + 10));
        assert!(long.cut);
        assert!(long.text.starts_with(&"é".repeat(MAX_TEXT_CHARS)));
        assert!(long.text.contains("The file was cut here"));
        assert!(long.text.contains(&MAX_TEXT_CHARS.to_string()));
    }

    #[test]
    #[allow(non_snake_case)]
    fn E13_C5_an_attached_text_file_is_read_back_from_its_copy() {
        let store = Store::open_in_memory().unwrap();
        let root = temp_root("extract");
        let chat = store.create_chat("Chat", None, "").unwrap();
        let attachment = attach(&store, &root, &chat.id, "a.csv", b"a,b\n1,2\n").unwrap();
        assert_eq!(extract_text(&root, &attachment).unwrap().text, "a,b\n1,2\n");
        std::fs::remove_dir_all(&root).unwrap();
    }

    /// A small PDF with one text per page (a real file, with a correct cross-reference table).
    fn pdf_with_pages(texts: &[&str]) -> Vec<u8> {
        let mut objects: Vec<String> = vec![
            "<< /Type /Catalog /Pages 2 0 R >>".to_owned(),
            String::new(),
            "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>".to_owned(),
        ];
        let mut kids = Vec::new();
        for text in texts {
            let page = objects.len() + 1;
            kids.push(format!("{page} 0 R"));
            let content = if text.is_empty() {
                String::new()
            } else {
                format!("BT /F1 18 Tf 72 700 Td ({text}) Tj ET")
            };
            objects.push(format!(
                "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents {} 0 R /Resources << /Font << /F1 3 0 R >> >> >>",
                page + 1
            ));
            objects.push(format!(
                "<< /Length {} >>\nstream\n{content}\nendstream",
                content.len()
            ));
        }
        objects[1] = format!(
            "<< /Type /Pages /Kids [{}] /Count {} >>",
            kids.join(" "),
            texts.len()
        );
        let mut out = b"%PDF-1.4\n".to_vec();
        let mut offsets = Vec::new();
        for (index, body) in objects.iter().enumerate() {
            offsets.push(out.len());
            out.extend(format!("{} 0 obj\n{body}\nendobj\n", index + 1).bytes());
        }
        let xref = out.len();
        out.extend(format!("xref\n0 {}\n0000000000 65535 f \n", objects.len() + 1).bytes());
        for offset in offsets {
            out.extend(format!("{offset:010} 00000 n \n").bytes());
        }
        out.extend(
            format!(
                "trailer\n<< /Size {} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n",
                objects.len() + 1
            )
            .bytes(),
        );
        out
    }

    #[test]
    #[allow(non_snake_case)]
    fn E13_C8_a_pdf_is_read_page_by_page_with_each_page_marked() {
        let text = extract_pdf(&pdf_with_pages(&["Alpha report", "Beta table"]))
            .unwrap()
            .text;
        let first = text.find("--- Page 1 ---").unwrap();
        let second = text.find("--- Page 2 ---").unwrap();
        assert!(first < text.find("Alpha report").unwrap());
        assert!(text.find("Alpha report").unwrap() < second);
        assert!(second < text.find("Beta table").unwrap());
    }

    #[test]
    #[allow(non_snake_case)]
    fn E13_C9_a_pdf_without_text_and_a_damaged_one_are_refused_with_the_reason() {
        let scanned = extract_pdf(&pdf_with_pages(&["", ""])).unwrap();
        let note = scanned.note.unwrap();
        assert!(note.contains("no text") && note.contains("could not be checked"));
        let damaged = extract_pdf(b"%PDF-1.4 this is not a pdf at all").unwrap_err();
        assert!(damaged.contains("damaged") || damaged.contains("cannot be read"));
    }

    #[test]
    #[allow(non_snake_case)]
    fn E13_C17_files_are_linked_to_their_message_and_images_are_read_with_their_type() {
        let store = Store::open_in_memory().unwrap();
        let root = temp_root("link");
        let chat = store.create_chat("Chat", None, "").unwrap();
        let note = attach(&store, &root, &chat.id, "n.txt", b"hi").unwrap();
        let picture = attach(&store, &root, &chat.id, "p.png", b"\x89PNG\r\n\x1a\n1234").unwrap();
        assert!(
            store
                .list_attachments(&chat.id)
                .unwrap()
                .iter()
                .all(|a| a.message_id.is_none())
        );
        let message = store.add_message(&chat.id, "user", "see files").unwrap();
        store
            .link_attachments(&[note.id.clone(), picture.id.clone()], message.id)
            .unwrap();
        assert!(
            store
                .list_attachments(&chat.id)
                .unwrap()
                .iter()
                .all(|a| a.message_id == Some(message.id))
        );
        let image = read_image(&root, &picture).unwrap();
        assert_eq!(image.mime, "image/png");
        assert!(!image.data.is_empty());
        assert!(read_image(&root, &note).is_err());
        std::fs::remove_dir_all(&root).unwrap();
    }
}
