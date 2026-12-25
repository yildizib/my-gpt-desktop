use std::io::Write;
use std::path::Path;

use serde::Deserialize;
use zip::write::SimpleFileOptions;

use crate::attachments;
use crate::db::Store;

/// One file of an export: where it goes inside the export and what it holds. The front end builds
/// the text (masked or raw); an original attachment is read here by its id.
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportEntry {
    pub path: String,
    pub text: Option<String>,
    pub attachment_id: Option<String>,
}

/// A path inside the export must stay inside it: relative, no `..`, no empty parts, no drive letters.
fn check_inner_path(path: &str) -> Result<(), String> {
    let bad = path.is_empty()
        || path.starts_with('/')
        || path.starts_with('\\')
        || path.contains(':')
        || path
            .split(['/', '\\'])
            .any(|part| part.is_empty() || part == "." || part == "..");
    if bad {
        return Err(format!("the export path is not allowed: {path}"));
    }
    Ok(())
}

fn bytes_of(store: &Store, root: &Path, entry: &ExportEntry) -> Result<Vec<u8>, String> {
    if let Some(text) = &entry.text {
        return Ok(text.clone().into_bytes());
    }
    let id = entry
        .attachment_id
        .as_deref()
        .ok_or_else(|| format!("{} has neither text nor a file", entry.path))?;
    let attachment = store
        .get_attachment(id)
        .map_err(|error| error.to_string())?
        .ok_or_else(|| format!("the file of {} is not attached any more", entry.path))?;
    attachments::read_file(root, &attachment)
        .map_err(|error| format!("could not read the file of {}: {error}", entry.path))
}

/// Writes an export to `target`: the single entry as it is, or all entries as a ZIP. The target is
/// written whole or not at all (a temporary file is renamed), and a failure says why.
pub fn write_export(
    store: &Store,
    root: &Path,
    target: &Path,
    entries: &[ExportEntry],
    as_zip: bool,
) -> Result<(), String> {
    if entries.is_empty() {
        return Err("there is nothing to export".to_owned());
    }
    for entry in entries {
        check_inner_path(&entry.path)?;
    }
    let mut data: Vec<u8> = Vec::new();
    if as_zip {
        let mut zip = zip::ZipWriter::new(std::io::Cursor::new(&mut data));
        for entry in entries {
            zip.start_file(&entry.path, SimpleFileOptions::default())
                .map_err(|error| error.to_string())?;
            zip.write_all(&bytes_of(store, root, entry)?)
                .map_err(|error| error.to_string())?;
        }
        zip.finish().map_err(|error| error.to_string())?;
    } else if let [entry] = entries {
        data = bytes_of(store, root, entry)?;
    } else {
        return Err("a plain export holds exactly one file".to_owned());
    }
    let mut temporary = target.as_os_str().to_owned();
    temporary.push(".part");
    let temporary = std::path::PathBuf::from(temporary);
    std::fs::write(&temporary, &data)
        .and_then(|()| std::fs::rename(&temporary, target))
        .map_err(|error| {
            let _ = std::fs::remove_file(&temporary);
            format!("could not write {}: {error}", target.display())
        })
}

#[cfg(test)]
#[allow(non_snake_case)]
mod tests {
    use super::*;
    use std::io::Read;

    fn text(path: &str, body: &str) -> ExportEntry {
        ExportEntry {
            path: path.to_owned(),
            text: Some(body.to_owned()),
            attachment_id: None,
        }
    }

    fn store() -> Store {
        Store::open_in_memory().unwrap()
    }

    #[test]
    fn E15_C2_a_single_file_is_written_where_asked() {
        let dir = tempfile::tempdir().unwrap();
        let target = dir.path().join("chat.md");
        write_export(
            &store(),
            dir.path(),
            &target,
            &[text("chat.md", "# Hi")],
            false,
        )
        .unwrap();
        assert_eq!(std::fs::read_to_string(&target).unwrap(), "# Hi");
        assert!(!dir.path().join("chat.md.part").exists());
    }

    #[test]
    fn E15_C2_a_failed_write_says_why_and_leaves_nothing_behind() {
        let dir = tempfile::tempdir().unwrap();
        let target = dir.path().join("missing-folder").join("chat.md");
        let error = write_export(
            &store(),
            dir.path(),
            &target,
            &[text("chat.md", "x")],
            false,
        )
        .unwrap_err();
        assert!(error.contains("could not write"));
    }

    #[test]
    fn E15_C3_a_zip_holds_every_entry() {
        let dir = tempfile::tempdir().unwrap();
        let target = dir.path().join("chat.zip");
        let entries = [text("chat.md", "# Hi"), text("files/notes.txt", "numbers")];
        write_export(&store(), dir.path(), &target, &entries, true).unwrap();
        let mut archive = zip::ZipArchive::new(std::fs::File::open(&target).unwrap()).unwrap();
        let mut body = String::new();
        archive
            .by_name("files/notes.txt")
            .unwrap()
            .read_to_string(&mut body)
            .unwrap();
        assert_eq!(body, "numbers");
        assert_eq!(archive.len(), 2);
    }

    #[test]
    fn E15_C2_a_path_that_leaves_the_export_is_refused() {
        let dir = tempfile::tempdir().unwrap();
        let target = dir.path().join("x.zip");
        for bad in ["../x", "/etc/x", "a//b", "C:/x", "a/../b", ""] {
            let error =
                write_export(&store(), dir.path(), &target, &[text(bad, "x")], true).unwrap_err();
            assert!(error.contains("not allowed"), "{bad}");
        }
    }

    #[test]
    fn E15_C3_a_missing_attachment_is_reported_not_skipped() {
        let dir = tempfile::tempdir().unwrap();
        let target = dir.path().join("x.zip");
        let entry = ExportEntry {
            path: "files/a.txt".to_owned(),
            text: None,
            attachment_id: Some("nope".to_owned()),
        };
        let error = write_export(&store(), dir.path(), &target, &[entry], true).unwrap_err();
        assert!(error.contains("not attached any more"));
        assert!(!target.exists());
    }
}
