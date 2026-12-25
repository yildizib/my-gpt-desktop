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

/// The most rows of one sheet that go to the model.
pub const MAX_SHEET_ROWS: usize = 1000;

/// The 0-based column of a cell reference such as `AB12`.
fn column_of(reference: &str) -> usize {
    reference
        .chars()
        .take_while(char::is_ascii_alphabetic)
        .fold(0, |acc, letter| {
            acc * 26 + (letter.to_ascii_uppercase() as usize - 'A' as usize + 1)
        })
        .saturating_sub(1)
}

/// The shared strings of a workbook, in order (each may be built of several runs).
fn shared_strings(bytes: &[u8]) -> Vec<String> {
    let Ok(xml) = read_part(bytes, "xl/sharedStrings.xml") else {
        return Vec::new();
    };
    let mut strings = Vec::new();
    let mut current = String::new();
    let mut in_text = false;
    for piece in pieces(&xml) {
        match piece {
            Piece::Open(tag) => match tag_name(tag) {
                "si" => current.clear(),
                "t" => in_text = true,
                _ => {}
            },
            Piece::Close(name) => match name {
                "t" => in_text = false,
                "si" => strings.push(std::mem::take(&mut current)),
                _ => {}
            },
            Piece::Text(text) if in_text => current.push_str(&unescape(text)),
            Piece::Text(_) => {}
        }
    }
    strings
}

/// The sheets of a workbook as (name, part path), in the order of the workbook.
fn sheet_parts(bytes: &[u8]) -> Result<Vec<(String, String)>, String> {
    let workbook = read_part(bytes, "xl/workbook.xml")?;
    let rels = read_part(bytes, "xl/_rels/workbook.xml.rels")?;
    let targets: Vec<(String, String)> = pieces(&rels)
        .filter_map(|piece| match piece {
            Piece::Open(tag) if tag_name(tag) == "Relationship" => Some((
                attribute(tag, "Id")?.to_owned(),
                attribute(tag, "Target")?.to_owned(),
            )),
            _ => None,
        })
        .collect();
    let sheets: Vec<(String, String)> = pieces(&workbook)
        .filter_map(|piece| match piece {
            Piece::Open(tag) if tag_name(tag) == "sheet" => {
                let name = unescape(attribute(tag, "name")?);
                let id = attribute(tag, "r:id")?;
                let target = &targets.iter().find(|(known, _)| known == id)?.1;
                let path = match target.strip_prefix('/') {
                    Some(absolute) => absolute.to_owned(),
                    None => format!("xl/{target}"),
                };
                Some((name, path))
            }
            _ => None,
        })
        .collect();
    if sheets.is_empty() {
        return Err("this workbook has no sheets".to_owned());
    }
    Ok(sheets)
}

/// One sheet as rows of cells joined by ` | `; the second value says the rows were cut.
fn sheet_rows(xml: &str, strings: &[String]) -> (Vec<String>, bool) {
    let mut rows: Vec<String> = Vec::new();
    let mut cut = false;
    let mut cells: Vec<String> = Vec::new();
    let (mut column, mut kind) = (0usize, String::new());
    let (mut value, mut in_value, mut in_inline) = (String::new(), false, false);
    for piece in pieces(xml) {
        match piece {
            Piece::Open(tag) => match tag_name(tag) {
                "row" => cells.clear(),
                "c" => {
                    column = attribute(tag, "r").map_or(cells.len(), column_of);
                    kind = attribute(tag, "t").unwrap_or("").to_owned();
                    value.clear();
                }
                "v" => in_value = true,
                "is" => in_inline = true,
                "t" if in_inline => in_value = true,
                _ => {}
            },
            Piece::Close(name) => match name {
                "v" | "t" => in_value = false,
                "is" => in_inline = false,
                "c" => {
                    let text = if kind == "s" {
                        value
                            .trim()
                            .parse::<usize>()
                            .ok()
                            .and_then(|at| strings.get(at))
                            .cloned()
                            .unwrap_or_default()
                    } else {
                        value.clone()
                    };
                    if cells.len() <= column {
                        cells.resize(column + 1, String::new());
                    }
                    cells[column] = text.replace(['\n', '\r'], " ").trim().to_owned();
                }
                "row" if cells.iter().any(|cell| !cell.is_empty()) => {
                    if rows.len() >= MAX_SHEET_ROWS {
                        cut = true;
                    } else {
                        rows.push(cells.join(" | "));
                    }
                }
                _ => {}
            },
            Piece::Text(text) if in_value => value.push_str(&unescape(text)),
            Piece::Text(_) => {}
        }
    }
    (rows, cut)
}

/// The text of a workbook: for every sheet its name and its rows. A formula gives its stored value.
pub fn xlsx_text(bytes: &[u8]) -> Result<String, String> {
    let strings = shared_strings(bytes);
    let mut out = Vec::new();
    for (name, path) in sheet_parts(bytes)? {
        let (rows, cut) = sheet_rows(&read_part(bytes, &path)?, &strings);
        let mut block = format!("## Sheet: {name}\n{}", rows.join("\n"));
        if cut {
            block.push_str(&format!(
                "\n[The sheet was cut here: only the first {MAX_SHEET_ROWS} rows are included.]"
            ));
        }
        out.push(block);
    }
    Ok(out.join("\n\n"))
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

    fn workbook(sheets: &[(&str, String)], strings: &[&str]) -> Vec<u8> {
        let mut parts: Vec<(String, String)> = Vec::new();
        let listing: String = sheets
            .iter()
            .enumerate()
            .map(|(i, (name, _))| {
                format!(
                    "<sheet name=\"{name}\" sheetId=\"{}\" r:id=\"rId{}\"/>",
                    i + 1,
                    i + 1
                )
            })
            .collect();
        parts.push((
            "xl/workbook.xml".into(),
            format!("<workbook><sheets>{listing}</sheets></workbook>"),
        ));
        let rels: String = sheets
            .iter()
            .enumerate()
            .map(|(i, _)| {
                format!(
                    "<Relationship Id=\"rId{}\" Target=\"worksheets/sheet{}.xml\"/>",
                    i + 1,
                    i + 1
                )
            })
            .collect();
        parts.push((
            "xl/_rels/workbook.xml.rels".into(),
            format!("<Relationships>{rels}</Relationships>"),
        ));
        let shared: String = strings
            .iter()
            .map(|s| format!("<si><t>{s}</t></si>"))
            .collect();
        parts.push((
            "xl/sharedStrings.xml".into(),
            format!("<sst>{shared}</sst>"),
        ));
        for (i, (_, body)) in sheets.iter().enumerate() {
            parts.push((
                format!("xl/worksheets/sheet{}.xml", i + 1),
                format!("<worksheet><sheetData>{body}</sheetData></worksheet>"),
            ));
        }
        let refs: Vec<(&str, &str)> = parts
            .iter()
            .map(|(n, b)| (n.as_str(), b.as_str()))
            .collect();
        zip_of(&refs)
    }

    #[test]
    #[allow(non_snake_case)]
    fn E13_C14_every_sheet_is_read_as_rows_and_a_formula_gives_its_value() {
        let bytes = workbook(
            &[
                (
                    "Sales",
                    "<row r=\"1\"><c r=\"A1\" t=\"s\"><v>0</v></c><c r=\"B1\" t=\"s\"><v>1</v></c></row>\
                     <row r=\"2\"><c r=\"A2\" t=\"s\"><v>2</v></c><c r=\"B2\"><v>10</v></c></row>\
                     <row r=\"3\"><c r=\"A3\" t=\"s\"><v>3</v></c><c r=\"B3\"><f>SUM(B2:B2)</f><v>10</v></c><c r=\"D3\" t=\"str\"><f>A3</f><v>done</v></c></row>"
                        .to_owned(),
                ),
                ("Notes", "<row r=\"1\"><c r=\"A1\" t=\"inlineStr\"><is><t>a &amp; b</t></is></c></row>".to_owned()),
            ],
            &["Item", "Qty", "Apple", "Total"],
        );
        assert_eq!(
            xlsx_text(&bytes).unwrap(),
            "## Sheet: Sales\nItem | Qty\nApple | 10\nTotal | 10 |  | done\n\n## Sheet: Notes\na & b"
        );
    }

    #[test]
    #[allow(non_snake_case)]
    fn E13_C15_a_sheet_over_the_row_limit_is_cut_and_says_so_and_a_damaged_workbook_is_refused() {
        let rows: String = (1..=MAX_SHEET_ROWS + 5)
            .map(|n| format!("<row r=\"{n}\"><c r=\"A{n}\"><v>{n}</v></c></row>"))
            .collect();
        let text = xlsx_text(&workbook(&[("Big", rows)], &[])).unwrap();
        assert!(text.contains(&format!("\n{MAX_SHEET_ROWS}\n[The sheet was cut here")));
        assert!(!text.contains(&format!("\n{}\n", MAX_SHEET_ROWS + 1)));
        assert!(
            xlsx_text(b"PK\x03\x04 broken")
                .unwrap_err()
                .contains("damaged")
        );
        assert!(
            xlsx_text(&zip_of(&[("xl/other.xml", "<a/>")]))
                .unwrap_err()
                .contains("damaged")
        );
    }
}
