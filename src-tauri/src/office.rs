//! Reading Office files (.docx now, .xlsx next): both are zip archives of XML parts.

use std::io::{Cursor, Read};

/// The most one part of an Office file may unpack to. A file that claims or grows beyond it is a
/// zip bomb and is refused.
const MAX_UNPACKED_BYTES: u64 = 50 * 1024 * 1024;

/// The text of one part of the archive, or the reason it cannot be read.
pub fn read_part(bytes: &[u8], name: &str) -> Result<String, String> {
    let mut archive = zip::ZipArchive::new(Cursor::new(bytes))
        .map_err(|_| "this file is damaged and cannot be read".to_owned())?;
    let part = archive
        .by_name(name)
        .map_err(|_| "this file is damaged: a part is missing".to_owned())?;
    if part.size() > MAX_UNPACKED_BYTES {
        return Err("this file unpacks to a huge size and is refused".to_owned());
    }
    let mut text = String::new();
    part.take(MAX_UNPACKED_BYTES + 1)
        .read_to_string(&mut text)
        .map_err(|_| "this file is damaged and cannot be read".to_owned())?;
    if text.len() as u64 > MAX_UNPACKED_BYTES {
        return Err("this file unpacks to a huge size and is refused".to_owned());
    }
    Ok(text)
}

/// Replaces the XML entities of a text (`&amp;`, `&#233;` ...).
pub fn unescape(text: &str) -> String {
    if !text.contains('&') {
        return text.to_owned();
    }
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    while let Some(start) = rest.find('&') {
        out.push_str(&rest[..start]);
        let tail = &rest[start..];
        let decoded = tail.find(';').filter(|end| *end <= 10).and_then(|end| {
            let name = &tail[1..end];
            let value = match name {
                "amp" => Some('&'),
                "lt" => Some('<'),
                "gt" => Some('>'),
                "quot" => Some('"'),
                "apos" => Some('\''),
                _ => name
                    .strip_prefix('#')
                    .and_then(|number| match number.strip_prefix(['x', 'X']) {
                        Some(hex) => u32::from_str_radix(hex, 16).ok(),
                        None => number.parse().ok(),
                    })
                    .and_then(char::from_u32),
            };
            value.map(|character| (character, end))
        });
        match decoded {
            Some((character, end)) => {
                out.push(character);
                rest = &tail[end + 1..];
            }
            None => {
                out.push('&');
                rest = &tail[1..];
            }
        }
    }
    out.push_str(rest);
    out
}

/// One piece of an XML document: a tag (its name with the attributes) or the text between tags.
enum Piece<'a> {
    Open(&'a str),
    Close(&'a str),
    Text(&'a str),
}

fn pieces(xml: &str) -> impl Iterator<Item = Piece<'_>> {
    let mut rest = xml;
    std::iter::from_fn(move || {
        if rest.is_empty() {
            return None;
        }
        if let Some(after) = rest.strip_prefix('<') {
            let end = after.find('>')?;
            let tag = &after[..end];
            rest = &after[end + 1..];
            if tag.starts_with('?') || tag.starts_with('!') {
                return Some(Piece::Text(""));
            }
            return Some(match tag.strip_prefix('/') {
                Some(name) => Piece::Close(name.trim()),
                None => Piece::Open(tag.trim_end_matches('/').trim()),
            });
        }
        let end = rest.find('<').unwrap_or(rest.len());
        let text = &rest[..end];
        rest = &rest[end..];
        Some(Piece::Text(text))
    })
}

fn tag_name(tag: &str) -> &str {
    tag.split(|c: char| c.is_whitespace() || c == '/')
        .next()
        .unwrap_or("")
}

fn attribute<'a>(tag: &'a str, name: &str) -> Option<&'a str> {
    let marker = format!("{name}=\"");
    let start = tag.find(&marker)? + marker.len();
    let end = tag[start..].find('"')?;
    Some(&tag[start..start + end])
}

/// The text of a Word document: paragraphs in order, headings with `#`, list items with `-`, and
/// each table row as its cells joined by ` | `.
pub fn docx_text(bytes: &[u8]) -> Result<String, String> {
    let xml = read_part(bytes, "word/document.xml")?;
    let mut blocks: Vec<String> = Vec::new();
    let mut paragraph = String::new();
    let mut heading = 0usize;
    let mut list = false;
    let mut in_text = false;
    let mut table_depth = 0usize;
    let mut cells: Vec<String> = Vec::new();
    let mut cell = String::new();

    for piece in pieces(&xml) {
        match piece {
            Piece::Open(tag) => match tag_name(tag) {
                "w:p" => {
                    paragraph.clear();
                    heading = 0;
                    list = false;
                }
                "w:pStyle" => {
                    let style = attribute(tag, "w:val").unwrap_or("").to_lowercase();
                    heading = if style == "title" {
                        1
                    } else {
                        style
                            .strip_prefix("heading")
                            .and_then(|level| level.trim().parse().ok())
                            .unwrap_or(0)
                    };
                }
                "w:numPr" => list = true,
                "w:t" => in_text = true,
                "w:tab" => paragraph.push('\t'),
                "w:br" | "w:cr" => paragraph.push('\n'),
                "w:tbl" => table_depth += 1,
                "w:tc" if table_depth == 1 => cell.clear(),
                "w:tr" if table_depth == 1 => cells.clear(),
                _ => {}
            },
            Piece::Close(name) => match name {
                "w:t" => in_text = false,
                "w:p" => {
                    let text = paragraph.trim();
                    if table_depth > 0 {
                        if !text.is_empty() {
                            if !cell.is_empty() {
                                cell.push(' ');
                            }
                            cell.push_str(text);
                        }
                    } else if !text.is_empty() {
                        blocks.push(if heading > 0 {
                            format!("{} {text}", "#".repeat(heading.min(6)))
                        } else if list {
                            format!("- {text}")
                        } else {
                            text.to_owned()
                        });
                    }
                }
                "w:tc" if table_depth == 1 => cells.push(cell.trim().to_owned()),
                "w:tr" if table_depth == 1 => blocks.push(cells.join(" | ")),
                "w:tbl" => table_depth = table_depth.saturating_sub(1),
                _ => {}
            },
            Piece::Text(text) => {
                if in_text {
                    paragraph.push_str(&unescape(text));
                }
            }
        }
    }
    Ok(blocks.join("\n"))
}

#[cfg(test)]
pub fn zip_of(parts: &[(&str, &str)]) -> Vec<u8> {
    use std::io::Write;
    let mut buffer = Cursor::new(Vec::new());
    let mut writer = zip::ZipWriter::new(&mut buffer);
    let options =
        zip::write::SimpleFileOptions::default().compression_method(zip::CompressionMethod::Stored);
    for (name, body) in parts {
        writer.start_file(*name, options).unwrap();
        writer.write_all(body.as_bytes()).unwrap();
    }
    writer.finish().unwrap();
    buffer.into_inner()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn document(body: &str) -> Vec<u8> {
        zip_of(&[(
            "word/document.xml",
            &format!(
                "<?xml version=\"1.0\"?><w:document xmlns:w=\"x\"><w:body>{body}</w:body></w:document>"
            ),
        )])
    }

    #[test]
    #[allow(non_snake_case)]
    fn E13_C11_paragraphs_headings_lists_and_tables_are_read_in_order() {
        let bytes = document(
            "<w:p><w:pPr><w:pStyle w:val=\"Heading1\"/></w:pPr><w:r><w:t>Report</w:t></w:r></w:p>\
             <w:p><w:r><w:t>Fish &amp; </w:t></w:r><w:r><w:t xml:space=\"preserve\">chips</w:t></w:r></w:p>\
             <w:p><w:pPr><w:numPr><w:ilvl w:val=\"0\"/></w:numPr></w:pPr><w:r><w:t>first item</w:t></w:r></w:p>\
             <w:tbl><w:tr><w:tc><w:p><w:r><w:t>Name</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Qty</w:t></w:r></w:p></w:tc></w:tr>\
             <w:tr><w:tc><w:p><w:r><w:t>Apple</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>3</w:t></w:r></w:p></w:tc></w:tr></w:tbl>\
             <w:p><w:r><w:t>End</w:t></w:r></w:p>",
        );
        assert_eq!(
            docx_text(&bytes).unwrap(),
            "# Report\nFish & chips\n- first item\nName | Qty\nApple | 3\nEnd"
        );
    }

    #[test]
    #[allow(non_snake_case)]
    fn E13_C12_a_damaged_file_and_a_zip_bomb_are_refused_with_the_reason() {
        let damaged = docx_text(b"PK\x03\x04 not really a zip").unwrap_err();
        assert!(damaged.contains("damaged"));
        let missing = docx_text(&zip_of(&[("other.xml", "<a/>")])).unwrap_err();
        assert!(missing.contains("damaged"));
        // a part that unpacks to more than the limit (small once compressed with deflate)
        let big = "a".repeat(MAX_UNPACKED_BYTES as usize + 10);
        let bomb = {
            use std::io::Write;
            let mut buffer = Cursor::new(Vec::new());
            let mut writer = zip::ZipWriter::new(&mut buffer);
            let options = zip::write::SimpleFileOptions::default()
                .compression_method(zip::CompressionMethod::Deflated);
            writer.start_file("word/document.xml", options).unwrap();
            writer.write_all(big.as_bytes()).unwrap();
            writer.finish().unwrap();
            buffer.into_inner()
        };
        assert!(bomb.len() < 1024 * 1024);
        assert!(docx_text(&bomb).unwrap_err().contains("huge"));
    }

    #[test]
    #[allow(non_snake_case)]
    fn E13_C11_entities_are_restored() {
        assert_eq!(
            unescape("a &lt; b &amp; &#233; &#x41; &unknown; &"),
            "a < b & é A &unknown; &"
        );
    }
}
