//! A small HTML reader for the web tools: turns a page into readable text and finds the results on a
//! DuckDuckGo result page. It is not a full HTML parser; it only needs tags, attributes and text.

/// Elements whose content is never text for a reader.
const SKIPPED: [&str; 6] = ["script", "style", "noscript", "template", "svg", "iframe"];
/// Elements that start a new line.
const BLOCKS: [&str; 22] = [
    "p",
    "div",
    "section",
    "article",
    "header",
    "footer",
    "main",
    "aside",
    "nav",
    "ul",
    "ol",
    "table",
    "tr",
    "blockquote",
    "pre",
    "form",
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
];

#[derive(Debug, PartialEq)]
pub enum Token<'a> {
    Text(&'a str),
    Tag {
        name: String,
        closing: bool,
        attrs: &'a str,
    },
}

/// Splits HTML into text and tags. Comments, doctypes and the content of `SKIPPED` elements are
/// dropped.
pub fn tokens(html: &str) -> Vec<Token<'_>> {
    // ASCII lower-casing keeps every byte offset, so positions found in `lower` fit `html`
    let lower = html.to_ascii_lowercase();
    let mut out = Vec::new();
    let mut at = 0;
    while let Some(offset) = html[at..].find('<') {
        let start = at + offset;
        if start > at {
            out.push(Token::Text(&html[at..start]));
        }
        if html[start..].starts_with("<!--") {
            at = html[start..]
                .find("-->")
                .map_or(html.len(), |end| start + end + 3);
            continue;
        }
        let Some(close) = html[start..].find('>') else {
            out.push(Token::Text(&html[start..]));
            at = html.len();
            break;
        };
        let end = start + close;
        let inner = &html[start + 1..end];
        at = end + 1;
        if inner.starts_with('!') || inner.starts_with('?') {
            continue;
        }
        let closing = inner.starts_with('/');
        let body = inner.trim_start_matches('/');
        let name_end = body
            .find(|c: char| c.is_whitespace() || c == '/')
            .unwrap_or(body.len());
        let name = body[..name_end].to_ascii_lowercase();
        if name.is_empty() || !name.chars().all(|c| c.is_ascii_alphanumeric()) {
            out.push(Token::Text(&html[start..=start])); // a "<" that is not a tag
            at = start + 1;
            continue;
        }
        if !closing && SKIPPED.contains(&name.as_str()) && !body.ends_with('/') {
            let end_tag = format!("</{name}");
            at = match lower[at..].find(&end_tag) {
                Some(found) => {
                    let tag_start = at + found;
                    html[tag_start..]
                        .find('>')
                        .map_or(html.len(), |gt| tag_start + gt + 1)
                }
                None => html.len(),
            };
            continue;
        }
        out.push(Token::Tag {
            name,
            closing,
            attrs: &body[name_end..],
        });
    }
    if at < html.len() {
        out.push(Token::Text(&html[at..]));
    }
    out
}

/// The value of one attribute (`href`, `class`), with its entities decoded.
pub fn attr(attrs: &str, name: &str) -> Option<String> {
    let lower = attrs.to_ascii_lowercase();
    let mut from = 0;
    while let Some(found) = lower[from..].find(name) {
        let start = from + found;
        from = start + name.len();
        let before_ok = start == 0 || lower.as_bytes()[start - 1].is_ascii_whitespace();
        let rest = attrs[from..].trim_start();
        if !before_ok || !rest.starts_with('=') {
            continue;
        }
        let value = rest[1..].trim_start();
        let raw = match value.chars().next() {
            Some(quote @ ('"' | '\'')) => value[1..].split(quote).next().unwrap_or(""),
            _ => value
                .split(|c: char| c.is_whitespace())
                .next()
                .unwrap_or(""),
        };
        return Some(decode_entities(raw));
    }
    None
}

/// Decodes the common named entities and every numeric one.
pub fn decode_entities(text: &str) -> String {
    if !text.contains('&') {
        return text.to_owned();
    }
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    while let Some(amp) = rest.find('&') {
        out.push_str(&rest[..amp]);
        rest = &rest[amp..];
        // search bytes, not a slice of the text: byte 12 can be inside a letter such as "ş"
        let end = rest.bytes().take(12).position(|byte| byte == b';');
        let decoded = end.and_then(|end| entity(&rest[1..end]).map(|c| (c, end)));
        match decoded {
            Some((c, end)) => {
                out.push(c);
                rest = &rest[end + 1..];
            }
            None => {
                out.push('&');
                rest = &rest[1..];
            }
        }
    }
    out.push_str(rest);
    out
}

fn entity(name: &str) -> Option<char> {
    let named = match name {
        "amp" => Some('&'),
        "lt" => Some('<'),
        "gt" => Some('>'),
        "quot" => Some('"'),
        "apos" => Some('\''),
        "nbsp" => Some(' '),
        "ndash" => Some('–'),
        "mdash" => Some('—'),
        "hellip" => Some('…'),
        "copy" => Some('©'),
        _ => None,
    };
    named.or_else(|| {
        let number = name.strip_prefix('#')?;
        let code = match number.strip_prefix(['x', 'X']) {
            Some(hex) => u32::from_str_radix(hex, 16).ok()?,
            None => number.parse().ok()?,
        };
        char::from_u32(code)
    })
}

/// The page title (if any) and the readable text of an HTML page.
pub fn to_text(html: &str) -> (Option<String>, String) {
    let mut title = None;
    let mut in_title = false;
    let mut in_head = false;
    let mut pre = 0usize;
    let mut out = String::new();
    for token in tokens(html) {
        match token {
            Token::Tag { name, closing, .. } => match name.as_str() {
                "title" => in_title = !closing,
                "head" => in_head = !closing,
                "br" => out.push('\n'),
                "li" if !closing => out.push_str("\n- "),
                "pre" => {
                    pre = if closing {
                        pre.saturating_sub(1)
                    } else {
                        pre + 1
                    };
                    out.push('\n');
                }
                block if BLOCKS.contains(&block) => out.push_str("\n\n"),
                "td" | "th" if !closing => out.push(' '),
                _ => {}
            },
            Token::Text(text) => {
                let text = decode_entities(text);
                if in_title {
                    let clean = collapse(&text);
                    if !clean.is_empty() {
                        title = Some(clean);
                    }
                } else if in_head {
                } else if pre > 0 {
                    out.push_str(&text);
                } else {
                    let clean = collapse(&text);
                    if !clean.is_empty() {
                        let needs_space = !out.is_empty()
                            && !out.ends_with(char::is_whitespace)
                            && text.starts_with(char::is_whitespace);
                        if needs_space {
                            out.push(' ');
                        }
                        out.push_str(&clean);
                        if text.ends_with(char::is_whitespace) {
                            out.push(' ');
                        }
                    }
                }
            }
        }
    }
    (title, tidy_lines(&out))
}

fn collapse(text: &str) -> String {
    text.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// Trims every line and keeps at most one empty line between paragraphs.
fn tidy_lines(text: &str) -> String {
    let mut out = String::new();
    let mut empty = 0;
    for line in text.lines().map(str::trim_end) {
        let line = line.trim_start_matches(' ');
        if line.is_empty() {
            empty += 1;
            continue;
        }
        if !out.is_empty() {
            out.push_str(if empty > 0 { "\n\n" } else { "\n" });
        }
        out.push_str(line);
        empty = 0;
    }
    out
}

/// One search result.
#[derive(Debug, Clone, PartialEq)]
pub struct Hit {
    pub title: String,
    pub url: String,
    pub snippet: String,
}

/// The results on a DuckDuckGo result page (the `html` and the `lite` page).
pub fn duckduckgo_hits(html: &str) -> Vec<Hit> {
    let mut hits: Vec<Hit> = Vec::new();
    // the element whose text is being read: (tag name, true for a title, false for a snippet)
    let mut reading: Option<(String, bool)> = None;
    let mut text = String::new();
    for token in tokens(html) {
        match token {
            Token::Tag {
                name,
                closing: false,
                attrs,
            } if reading.is_none() => {
                let class = attr(attrs, "class").unwrap_or_default();
                let classes: Vec<&str> = class.split_whitespace().collect();
                if name == "a"
                    && (classes.contains(&"result__a") || classes.contains(&"result-link"))
                {
                    let Some(url) = attr(attrs, "href").and_then(|href| result_url(&href)) else {
                        continue; // an ad or a link inside DuckDuckGo
                    };
                    hits.push(Hit {
                        title: String::new(),
                        url,
                        snippet: String::new(),
                    });
                    reading = Some((name, true));
                    text.clear();
                } else if (classes.contains(&"result__snippet")
                    || classes.contains(&"result-snippet"))
                    && !hits.is_empty()
                {
                    reading = Some((name, false));
                    text.clear();
                }
            }
            Token::Tag {
                name,
                closing: true,
                ..
            } if reading.as_ref().is_some_and(|(open, _)| *open == name) => {
                let (_, is_title) = reading.take().unwrap_or_default();
                let clean = collapse(&text);
                if let Some(hit) = hits.last_mut() {
                    if is_title {
                        hit.title = clean;
                    } else if hit.snippet.is_empty() {
                        hit.snippet = clean;
                    }
                }
            }
            Token::Text(part) if reading.is_some() => {
                text.push_str(&decode_entities(part));
            }
            _ => {}
        }
    }
    hits.retain(|hit| !hit.title.is_empty());
    hits
}

/// The real address of a result link; DuckDuckGo wraps some links in `/l/?uddg=<address>`. Ads
/// (`/y.js`) and other links to DuckDuckGo itself are `None`.
fn result_url(href: &str) -> Option<String> {
    let full = if href.starts_with("//") {
        format!("https:{href}")
    } else {
        href.to_owned()
    };
    let parsed = url::Url::parse(&full).ok()?;
    let on_duckduckgo = parsed
        .host_str()
        .is_some_and(|host| host == "duckduckgo.com" || host.ends_with(".duckduckgo.com"));
    if !on_duckduckgo {
        return matches!(parsed.scheme(), "http" | "https").then_some(full);
    }
    if parsed.path() != "/l/" {
        return None;
    }
    parsed
        .query_pairs()
        .find(|(key, _)| key == "uddg")
        .map(|(_, value)| value.into_owned())
}

#[cfg(test)]
#[allow(non_snake_case)]
mod tests {
    use super::*;

    #[test]
    fn E18_C4_the_text_of_a_page_has_no_script_style_or_tags() {
        let html = r#"<!doctype html><html><head><title>Hello &amp; welcome</title>
            <style>p { color: red }</style><script>var x = "<p>no</p>";</script></head>
            <body><nav>Menu</nav><h1>Big   news</h1><p>First <b>bold</b> line.<br>Second</p>
            <ul><li>one</li><li>two</li></ul><!-- hidden --><p>5 &lt; 6 &#x27;ok&#39;</p></body></html>"#;
        let (title, text) = to_text(html);
        assert_eq!(title.as_deref(), Some("Hello & welcome"));
        assert_eq!(
            text,
            "Menu\n\nBig news\n\nFirst bold line.\nSecond\n\n- one\n- two\n\n5 < 6 'ok'"
        );
    }

    #[test]
    fn E18_C4_a_lone_less_than_sign_stays_text() {
        let (_, text) = to_text("<p>a < b and c<d</p>");
        assert_eq!(text, "a < b and c<d");
    }

    #[test]
    fn E19_C1_an_ampersand_before_non_ascii_text_does_not_panic() {
        // the 12th byte after the "&" falls inside a letter of more than one byte
        for text in [
            "R&D şğışğışğı",
            "&şğışğışğı",
            "a&ééééééé",
            "x&日本語日本語",
            "&👍👍👍👍",
        ] {
            assert_eq!(decode_entities(text), text);
        }
        assert_eq!(
            decode_entities("Ağaç &amp; çiçek &ouml; şiir"),
            "Ağaç & çiçek &ouml; şiir"
        );
    }

    #[test]
    fn E19_C1_turkish_pages_and_search_results_are_read() {
        let html = r#"<a class="result__a" href="https://example.com/">R&D şğışğışğı</a>
            <a class="result__snippet" href="x">Ar-Ge &amp; R&D çalışmaları</a>"#;
        assert_eq!(
            duckduckgo_hits(html),
            vec![Hit {
                title: "R&D şğışğışğı".into(),
                url: "https://example.com/".into(),
                snippet: "Ar-Ge & R&D çalışmaları".into()
            }]
        );
        let (_, text) = to_text("<p>R&D şğışğışğı</p>");
        assert_eq!(text, "R&D şğışğışğı");
    }

    #[test]
    fn E18_C6_the_results_of_the_duckduckgo_html_page_are_read() {
        let html = r#"<div class="result results_links web-result"><h2 class="result__title">
            <a rel="nofollow" class="result__a" href="https://sqlite.org/json1.html">JSON Functions - <b>SQLite</b></a></h2>
            <a class="result__url" href="https://sqlite.org/json1.html">sqlite.org</a>
            <a class="result__snippet" href="https://sqlite.org/json1.html">Learn <b>SQLite&#x27;s</b> JSON.</a></div>
            <div class="result"><a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Frust%2Dlang.org%2F&amp;rut=abc">Rust</a>
            <a class="result__snippet" href="x">A language.</a></div>
            <div class="result result--ad"><a class="result__a" href="https://duckduckgo.com/y.js?ad=1">Ad</a></div>"#;
        assert_eq!(
            duckduckgo_hits(html),
            vec![
                Hit {
                    title: "JSON Functions - SQLite".into(),
                    url: "https://sqlite.org/json1.html".into(),
                    snippet: "Learn SQLite's JSON.".into()
                },
                Hit {
                    title: "Rust".into(),
                    url: "https://rust-lang.org/".into(),
                    snippet: "A language.".into()
                },
            ]
        );
    }

    #[test]
    fn E18_C6_the_results_of_the_duckduckgo_lite_page_are_read() {
        let html = r#"<tr><td>1.&nbsp;</td><td><a rel="nofollow" href="https://sqlite.org/json1.html" class='result-link'>JSON Functions</a></td></tr>
            <tr><td>&nbsp;</td><td class='result-snippet'> Learn <b>JSON</b>. </td></tr>"#;
        assert_eq!(
            duckduckgo_hits(html),
            vec![Hit {
                title: "JSON Functions".into(),
                url: "https://sqlite.org/json1.html".into(),
                snippet: "Learn JSON.".into()
            }]
        );
    }
}
