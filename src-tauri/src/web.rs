//! Web access for the model: `web_fetch` reads one page and `web_search` searches the web. Both run
//! here in the Rust core, need no API key and are off until the user turns them on. The front end
//! asks the user before every call and masks what comes back; the arguments go out as the model
//! wrote them (placeholders are never replaced by real values for these tools).

use std::net::{IpAddr, Ipv4Addr, Ipv6Addr, ToSocketAddrs};
use std::path::PathBuf;
use std::sync::Mutex;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use url::{Host, Url};

use crate::provider::ToolDefinition;
use crate::tools::ToolSet;
use crate::web_html::{self, Hit};

pub const FETCH_TOOL: &str = "web_fetch";
pub const SEARCH_TOOL: &str = "web_search";
/// The longest text a page gives the model.
const MAX_TEXT_CHARS: usize = 20_000;
/// The most bytes read from one answer.
const MAX_BODY_BYTES: u64 = 3_000_000;
const MAX_REDIRECTS: usize = 5;
const MAX_RESULTS: usize = 8;
const TIMEOUT: Duration = Duration::from_secs(20);
const DUCKDUCKGO_HTML: &str = "https://html.duckduckgo.com/html/";
const DUCKDUCKGO_LITE: &str = "https://lite.duckduckgo.com/lite/";
const LOCAL_REFUSAL: &str =
    "This address is on this computer or the local network, so it was not opened.";
const BLOCKED_SEARCH: &str = "DuckDuckGo refused the search for now (too many searches). Try again in a minute, or set a SearXNG address in Settings, Tools.";

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct WebSettings {
    pub enabled: bool,
    /// The address of a SearXNG instance; empty means DuckDuckGo.
    pub searxng: String,
}

impl WebSettings {
    fn problem(&self) -> Option<String> {
        let address = self.searxng.trim();
        if address.is_empty() {
            return None;
        }
        match Url::parse(address) {
            Ok(url) if matches!(url.scheme(), "http" | "https") => None,
            _ => Some("The SearXNG address must start with http:// or https://.".to_owned()),
        }
    }
}

pub enum Request {
    Get(String),
    PostForm(String, Vec<(String, String)>),
}

pub struct Response {
    pub status: u16,
    pub location: Option<String>,
    pub content_type: String,
    pub body: Vec<u8>,
}

/// Sends one request without following redirects (each hop is checked first).
pub trait Http: Send + Sync {
    fn send(&self, request: Request) -> Result<Response, String>;
}

/// The addresses a host name stands for.
pub trait Resolve: Send + Sync {
    fn addresses(&self, host: &str, port: u16) -> Result<Vec<IpAddr>, String>;
}

pub struct UreqHttp;

impl Http for UreqHttp {
    fn send(&self, request: Request) -> Result<Response, String> {
        let agent: ureq::Agent = ureq::Agent::config_builder()
            .http_status_as_error(false)
            .max_redirects(0)
            .timeout_global(Some(TIMEOUT))
            .user_agent(concat!("my-gpt-desktop/", env!("CARGO_PKG_VERSION")))
            .build()
            .into();
        let result = match &request {
            Request::Get(url) => agent.get(url).call(),
            Request::PostForm(url, form) => agent
                .post(url)
                .send_form(form.iter().map(|(k, v)| (k.as_str(), v.as_str()))),
        };
        let mut response = result.map_err(|_| "The address could not be reached.".to_owned())?;
        let header = |name: &str| {
            response
                .headers()
                .get(name)
                .and_then(|value| value.to_str().ok())
                .map(str::to_owned)
        };
        let location = header("location");
        let content_type = header("content-type").unwrap_or_default();
        let status = response.status().as_u16();
        let body = response
            .body_mut()
            .with_config()
            .limit(MAX_BODY_BYTES)
            .read_to_vec()
            .map_err(|_| "The answer could not be read (it may be too large).".to_owned())?;
        Ok(Response {
            status,
            location,
            content_type,
            body,
        })
    }
}

pub struct SystemResolver;

impl Resolve for SystemResolver {
    fn addresses(&self, host: &str, port: u16) -> Result<Vec<IpAddr>, String> {
        (host, port)
            .to_socket_addrs()
            .map(|found| found.map(|address| address.ip()).collect())
            .map_err(|_| format!("The address {host} could not be found."))
    }
}

/// Whether an address is on the public internet (not this computer or a local network).
pub fn is_public(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => is_public_v4(v4),
        IpAddr::V6(v6) => match v6.to_ipv4_mapped() {
            Some(v4) => is_public_v4(v4),
            None => is_public_v6(v6),
        },
    }
}

fn is_public_v4(ip: Ipv4Addr) -> bool {
    let [a, b, ..] = ip.octets();
    !(ip.is_loopback()
        || ip.is_private()
        || ip.is_link_local()
        || ip.is_unspecified()
        || ip.is_broadcast()
        || ip.is_documentation()
        || ip.is_multicast()
        || a == 0
        || (a == 100 && (64..128).contains(&b)) // shared address space (carrier NAT)
        || (a == 198 && (b == 18 || b == 19)) // benchmarking
        || a >= 240)
}

fn is_public_v6(ip: Ipv6Addr) -> bool {
    let first = ip.segments()[0];
    !(ip.is_loopback()
        || ip.is_unspecified()
        || ip.is_multicast()
        || (first & 0xfe00) == 0xfc00 // unique local
        || (first & 0xffc0) == 0xfe80) // link-local
}

pub struct WebAccess {
    path: Option<PathBuf>,
    settings: Mutex<WebSettings>,
    http: Box<dyn Http>,
    resolver: Box<dyn Resolve>,
}

impl WebAccess {
    pub fn open(path: PathBuf) -> Self {
        let settings = std::fs::read_to_string(&path)
            .ok()
            .and_then(|text| serde_json::from_str(&text).ok())
            .unwrap_or_default();
        Self {
            path: Some(path),
            settings: Mutex::new(settings),
            http: Box::new(UreqHttp),
            resolver: Box::new(SystemResolver),
        }
    }

    #[cfg(test)]
    fn with(settings: WebSettings, http: Box<dyn Http>, resolver: Box<dyn Resolve>) -> Self {
        Self {
            path: None,
            settings: Mutex::new(settings),
            http,
            resolver,
        }
    }

    pub fn settings(&self) -> WebSettings {
        self.settings
            .lock()
            .map(|settings| settings.clone())
            .unwrap_or_default()
    }

    pub fn save(&self, settings: WebSettings) -> Result<(), String> {
        if let Some(problem) = settings.problem() {
            return Err(problem);
        }
        let settings = WebSettings {
            enabled: settings.enabled,
            searxng: settings.searxng.trim().trim_end_matches('/').to_owned(),
        };
        if let Some(path) = &self.path {
            let text =
                serde_json::to_string_pretty(&settings).map_err(|error| error.to_string())?;
            std::fs::write(path, text).map_err(|error| error.to_string())?;
        }
        *self
            .settings
            .lock()
            .map_err(|_| "the web settings are unavailable".to_owned())? = settings;
        Ok(())
    }

    /// Refuses an address the model chose when it is not on the public internet.
    fn check_public(&self, url: &Url) -> Result<(), String> {
        let port = url.port_or_known_default().unwrap_or(80);
        let addresses = match url.host() {
            Some(Host::Ipv4(ip)) => vec![IpAddr::V4(ip)],
            Some(Host::Ipv6(ip)) => vec![IpAddr::V6(ip)],
            Some(Host::Domain(name)) => {
                let name = name.trim_end_matches('.').to_ascii_lowercase();
                if name == "localhost" || name.ends_with(".localhost") || name.ends_with(".local") {
                    return Err(LOCAL_REFUSAL.to_owned());
                }
                self.resolver.addresses(&name, port)?
            }
            None => return Err("The address has no host.".to_owned()),
        };
        if addresses.is_empty() {
            return Err("The address could not be found.".to_owned());
        }
        if addresses.iter().any(|ip| !is_public(*ip)) {
            return Err(LOCAL_REFUSAL.to_owned());
        }
        Ok(())
    }

    /// Reads one page and gives its title and readable text.
    pub fn fetch(&self, address: &str) -> Result<String, String> {
        let mut url = Url::parse(address.trim())
            .map_err(|_| format!("\"{address}\" is not a web address."))?;
        if !matches!(url.scheme(), "http" | "https") {
            return Err("Only http and https addresses can be opened.".to_owned());
        }
        let mut hops = 0;
        let response = loop {
            self.check_public(&url)?;
            let response = self.http.send(Request::Get(url.to_string()))?;
            let redirect = (300..400).contains(&response.status);
            match (redirect, &response.location) {
                (true, Some(location)) if hops < MAX_REDIRECTS => {
                    url = url
                        .join(location)
                        .map_err(|_| "The page sent a broken redirect.".to_owned())?;
                    if !matches!(url.scheme(), "http" | "https") {
                        return Err(
                            "The page redirected to an address that is not http or https."
                                .to_owned(),
                        );
                    }
                    hops += 1;
                }
                (true, _) => return Err("The page redirected too many times.".to_owned()),
                _ => break response,
            }
        };
        if !(200..300).contains(&response.status) {
            return Err(format!(
                "The page answered with status {}.",
                response.status
            ));
        }
        let kind = response.content_type.to_ascii_lowercase();
        let is_text = kind.is_empty()
            || kind.starts_with("text/")
            || kind.contains("json")
            || kind.contains("xml");
        if !is_text {
            return Err(format!("This is not a text page ({kind})."));
        }
        let body = String::from_utf8_lossy(&response.body);
        let looks_html = kind.contains("html")
            || body.trim_start().get(..15).is_some_and(|start| {
                let start = start.to_ascii_lowercase();
                start.starts_with("<!doctype html") || start.starts_with("<html")
            });
        let (title, text) = if looks_html {
            web_html::to_text(&body)
        } else {
            (None, body.trim().to_owned())
        };
        let mut out = String::new();
        if let Some(title) = title {
            out.push_str(&format!("Title: {title}\n"));
        }
        out.push_str(&format!("Address: {url}\n\n"));
        out.push_str(&cut(&text, MAX_TEXT_CHARS));
        Ok(out)
    }

    /// Searches the web and lists the results.
    pub fn search(&self, query: &str) -> Result<String, String> {
        let query = query.trim();
        if query.is_empty() {
            return Err("The search needs a query.".to_owned());
        }
        let searxng = self.settings().searxng;
        let hits = if searxng.is_empty() {
            self.search_duckduckgo(query)?
        } else {
            self.search_searxng(&searxng, query)?
        };
        if hits.is_empty() {
            return Ok(format!("No results for \"{query}\"."));
        }
        let lines: Vec<String> = hits
            .iter()
            .take(MAX_RESULTS)
            .enumerate()
            .map(|(index, hit)| {
                let mut line = format!("{}. {}\n   {}", index + 1, hit.title, hit.url);
                if !hit.snippet.is_empty() {
                    line.push_str(&format!("\n   {}", hit.snippet));
                }
                line
            })
            .collect();
        Ok(format!(
            "Results for \"{query}\":\n\n{}",
            lines.join("\n\n")
        ))
    }

    fn search_duckduckgo(&self, query: &str) -> Result<Vec<Hit>, String> {
        for page in [DUCKDUCKGO_HTML, DUCKDUCKGO_LITE] {
            let form = vec![("q".to_owned(), query.to_owned())];
            let response = self.http.send(Request::PostForm(page.to_owned(), form))?;
            let body = String::from_utf8_lossy(&response.body);
            let hits = web_html::duckduckgo_hits(&body);
            if response.status == 200 && !(hits.is_empty() && body.contains("anomaly")) {
                return Ok(hits);
            }
        }
        Err(BLOCKED_SEARCH.to_owned())
    }

    fn search_searxng(&self, base: &str, query: &str) -> Result<Vec<Hit>, String> {
        let mut url = Url::parse(&format!("{base}/search"))
            .map_err(|_| "The SearXNG address is not valid.".to_owned())?;
        url.query_pairs_mut()
            .append_pair("q", query)
            .append_pair("format", "json");
        let response = self.http.send(Request::Get(url.to_string()))?;
        if response.status != 200 {
            return Err(format!(
                "SearXNG answered with status {} (is the JSON format turned on?).",
                response.status
            ));
        }
        let answer: Value = serde_json::from_slice(&response.body)
            .map_err(|_| "SearXNG did not answer with JSON.".to_owned())?;
        let text =
            |item: &Value, key: &str| item[key].as_str().unwrap_or_default().trim().to_owned();
        Ok(answer["results"]
            .as_array()
            .map(|results| {
                results
                    .iter()
                    .map(|item| Hit {
                        title: text(item, "title"),
                        url: text(item, "url"),
                        snippet: text(item, "content"),
                    })
                    .filter(|hit| !hit.title.is_empty() && !hit.url.is_empty())
                    .collect()
            })
            .unwrap_or_default())
    }
}

fn cut(text: &str, max_chars: usize) -> String {
    match text.char_indices().nth(max_chars) {
        Some((at, _)) => format!("{}\n\n[The page is longer; the rest was cut.]", &text[..at]),
        None => text.to_owned(),
    }
}

fn string_argument<'a>(arguments: &'a Value, key: &str) -> Result<&'a str, String> {
    arguments[key]
        .as_str()
        .filter(|value| !value.trim().is_empty())
        .ok_or_else(|| format!("The \"{key}\" argument is missing."))
}

impl ToolSet for WebAccess {
    fn definitions(&self) -> Vec<ToolDefinition> {
        if !self.settings().enabled {
            return Vec::new();
        }
        vec![
            ToolDefinition {
                name: FETCH_TOOL.to_owned(),
                description: "Read one public web page (http or https) and get its title and text. Pages on this computer or the local network are not opened.".to_owned(),
                parameters: json!({
                    "type": "object",
                    "properties": { "url": { "type": "string", "description": "The full address, starting with http:// or https://" } },
                    "required": ["url"],
                }),
            },
            ToolDefinition {
                name: SEARCH_TOOL.to_owned(),
                description: "Search the web and get titles, addresses and short snippets of the results. Use web_fetch to read a result.".to_owned(),
                parameters: json!({
                    "type": "object",
                    "properties": { "query": { "type": "string", "description": "What to search for" } },
                    "required": ["query"],
                }),
            },
        ]
    }

    fn call(&self, name: &str, arguments: &Value) -> Option<Result<String, String>> {
        if name != FETCH_TOOL && name != SEARCH_TOOL {
            return None;
        }
        if !self.settings().enabled {
            return Some(Err(
                "Web access is off. The user can turn it on in Settings, Tools.".to_owned(),
            ));
        }
        Some(if name == FETCH_TOOL {
            string_argument(arguments, "url").and_then(|url| self.fetch(url))
        } else {
            string_argument(arguments, "query").and_then(|query| self.search(query))
        })
    }
}

#[cfg(test)]
#[allow(non_snake_case)]
mod tests {
    use super::*;
    use std::collections::HashMap;
    use std::sync::Arc;

    /// A canned answer: status, redirect target, content type, body.
    type Answer = (u16, Option<String>, String, String);

    /// Answers by address; records every request.
    #[derive(Default, Clone)]
    struct FakeHttp {
        answers: Arc<Mutex<HashMap<String, Vec<Answer>>>>,
        sent: Arc<Mutex<Vec<String>>>,
    }

    impl FakeHttp {
        fn answer(self, url: &str, status: u16, content_type: &str, body: &str) -> Self {
            self.push(url, (status, None, content_type.into(), body.into()))
        }
        fn redirect(self, url: &str, to: &str) -> Self {
            self.push(url, (302, Some(to.into()), String::new(), String::new()))
        }
        fn push(self, url: &str, answer: Answer) -> Self {
            self.answers
                .lock()
                .unwrap()
                .entry(url.into())
                .or_default()
                .push(answer);
            self
        }
        fn sent(&self) -> Vec<String> {
            self.sent.lock().unwrap().clone()
        }
    }

    impl Http for FakeHttp {
        fn send(&self, request: Request) -> Result<Response, String> {
            let (url, line) = match &request {
                Request::Get(url) => (url.clone(), format!("GET {url}")),
                Request::PostForm(url, form) => (url.clone(), format!("POST {url} {form:?}")),
            };
            self.sent.lock().unwrap().push(line);
            let mut answers = self.answers.lock().unwrap();
            let queue = answers.get_mut(&url).ok_or("no answer")?;
            let (status, location, content_type, body) = if queue.len() > 1 {
                queue.remove(0)
            } else {
                queue[0].clone()
            };
            Ok(Response {
                status,
                location,
                content_type,
                body: body.into_bytes(),
            })
        }
    }

    /// Every host is public (93.184.216.34) unless listed.
    struct FakeResolver(HashMap<&'static str, IpAddr>);

    impl Resolve for FakeResolver {
        fn addresses(&self, host: &str, _port: u16) -> Result<Vec<IpAddr>, String> {
            Ok(vec![
                self.0
                    .get(host)
                    .copied()
                    .unwrap_or(IpAddr::V4(Ipv4Addr::new(93, 184, 216, 34))),
            ])
        }
    }

    fn web(http: FakeHttp) -> WebAccess {
        web_with(
            http,
            WebSettings {
                enabled: true,
                searxng: String::new(),
            },
            HashMap::new(),
        )
    }

    fn web_with(
        http: FakeHttp,
        settings: WebSettings,
        hosts: HashMap<&'static str, IpAddr>,
    ) -> WebAccess {
        WebAccess::with(settings, Box::new(http), Box::new(FakeResolver(hosts)))
    }

    #[test]
    fn E18_C4_a_page_is_read_as_title_and_text() {
        let http = FakeHttp::default().answer(
            "https://example.com/",
            200,
            "text/html; charset=utf-8",
            "<html><head><title>Example</title><script>x()</script></head><body><p>Hello <b>web</b></p></body></html>",
        );
        let text = web(http).fetch("https://example.com/").unwrap();
        assert_eq!(
            text,
            "Title: Example\nAddress: https://example.com/\n\nHello web"
        );
    }

    #[test]
    fn E18_C4_plain_text_is_kept_and_a_long_page_is_cut() {
        let long = "a".repeat(MAX_TEXT_CHARS + 50);
        let http = FakeHttp::default()
            .answer("https://example.com/a.txt", 200, "text/plain", "just text")
            .answer("https://example.com/long", 200, "text/plain", &long);
        let web = web(http);
        assert!(
            web.fetch("https://example.com/a.txt")
                .unwrap()
                .ends_with("\n\njust text")
        );
        let cut_text = web.fetch("https://example.com/long").unwrap();
        assert!(cut_text.ends_with("[The page is longer; the rest was cut.]"));
        assert!(cut_text.len() < MAX_TEXT_CHARS + 200);
    }

    #[test]
    fn E18_C4_other_schemes_binary_files_and_errors_are_refused() {
        let http = FakeHttp::default()
            .answer("https://example.com/f.zip", 200, "application/zip", "PK")
            .answer("https://example.com/missing", 404, "text/html", "no");
        let web = web(http.clone());
        for address in [
            "file:///etc/passwd",
            "ftp://example.com/x",
            "javascript:alert(1)",
        ] {
            assert_eq!(
                web.fetch(address).unwrap_err(),
                "Only http and https addresses can be opened."
            );
        }
        assert!(
            web.fetch("not an address")
                .unwrap_err()
                .contains("is not a web address")
        );
        assert!(
            web.fetch("https://example.com/f.zip")
                .unwrap_err()
                .contains("not a text page")
        );
        assert!(
            web.fetch("https://example.com/missing")
                .unwrap_err()
                .contains("status 404")
        );
        assert_eq!(http.sent().len(), 2);
    }

    #[test]
    fn E18_C4_a_redirect_is_followed() {
        let http = FakeHttp::default()
            .redirect("http://example.com/old", "/new")
            .answer("http://example.com/new", 200, "text/plain", "moved here");
        let text = web(http).fetch("http://example.com/old").unwrap();
        assert!(text.contains("Address: http://example.com/new"));
        assert!(text.ends_with("moved here"));
    }

    #[test]
    fn E18_C5_local_and_private_addresses_are_refused_before_any_request() {
        let http = FakeHttp::default();
        let hosts = HashMap::from([
            ("router.example", IpAddr::V4(Ipv4Addr::new(192, 168, 1, 1))),
            ("rebind.example", IpAddr::V6(Ipv6Addr::LOCALHOST)),
        ]);
        let web = web_with(
            http.clone(),
            WebSettings {
                enabled: true,
                searxng: String::new(),
            },
            hosts,
        );
        for address in [
            "http://localhost:8080/",
            "http://printer.local/",
            "http://127.0.0.1/",
            "http://10.0.0.5/admin",
            "http://172.16.3.4/",
            "http://192.168.1.1/",
            "http://169.254.169.254/latest/meta-data/",
            "http://100.64.0.1/",
            "http://0.0.0.0/",
            "http://[::1]/",
            "http://[fd00::1]/",
            "http://[fe80::1]/",
            "http://[::ffff:127.0.0.1]/",
            "http://router.example/",
            "http://rebind.example/",
        ] {
            assert_eq!(web.fetch(address).unwrap_err(), LOCAL_REFUSAL, "{address}");
        }
        assert!(http.sent().is_empty());
    }

    #[test]
    fn E18_C5_a_redirect_to_a_local_address_is_refused() {
        let http =
            FakeHttp::default().redirect("https://example.com/go", "http://127.0.0.1:9000/secret");
        let web = web(http.clone());
        assert_eq!(
            web.fetch("https://example.com/go").unwrap_err(),
            LOCAL_REFUSAL
        );
        assert_eq!(http.sent(), ["GET https://example.com/go"]);
    }

    #[test]
    fn E18_C5_public_addresses_pass_the_check() {
        for ip in ["93.184.216.34", "1.1.1.1", "2606:4700:4700::1111"] {
            assert!(is_public(ip.parse().unwrap()), "{ip}");
        }
    }

    const DDG_PAGE: &str = r#"<a class="result__a" href="https://sqlite.org/json1.html">JSON Functions</a>
        <a class="result__snippet" href="x">Learn JSON.</a>"#;

    #[test]
    fn E18_C6_a_search_goes_to_duckduckgo_and_lists_the_results() {
        let http = FakeHttp::default().answer(DUCKDUCKGO_HTML, 200, "text/html", DDG_PAGE);
        let text = web(http.clone()).search("sqlite json").unwrap();
        assert_eq!(
            text,
            "Results for \"sqlite json\":\n\n1. JSON Functions\n   https://sqlite.org/json1.html\n   Learn JSON."
        );
        assert_eq!(
            http.sent(),
            [format!("POST {DUCKDUCKGO_HTML} [(\"q\", \"sqlite json\")]")]
        );
    }

    #[test]
    fn E18_C6_a_refused_search_tries_the_lite_page_then_says_why() {
        let lite = r#"<a href="https://sqlite.org/" class='result-link'>SQLite</a>"#;
        let http = FakeHttp::default()
            .answer(DUCKDUCKGO_HTML, 202, "text/html", "<p>anomaly</p>")
            .answer(DUCKDUCKGO_LITE, 200, "text/html", lite);
        assert!(
            web(http)
                .search("sqlite")
                .unwrap()
                .contains("1. SQLite\n   https://sqlite.org/")
        );

        let blocked = FakeHttp::default()
            .answer(DUCKDUCKGO_HTML, 202, "text/html", "anomaly")
            .answer(DUCKDUCKGO_LITE, 202, "text/html", "anomaly");
        assert_eq!(web(blocked).search("sqlite").unwrap_err(), BLOCKED_SEARCH);
    }

    #[test]
    fn E18_C6_a_searxng_address_is_used_when_set_even_on_this_computer() {
        let answer = r#"{"results":[{"title":"SQLite","url":"https://sqlite.org/","content":"Small. Fast."},{"title":"","url":"x"}]}"#;
        let http = FakeHttp::default().answer(
            "http://localhost:8888/search?q=sqlite+db&format=json",
            200,
            "application/json",
            answer,
        );
        let settings = WebSettings {
            enabled: true,
            searxng: "http://localhost:8888".into(),
        };
        let text = web_with(http, settings, HashMap::new())
            .search("sqlite db")
            .unwrap();
        assert_eq!(
            text,
            "Results for \"sqlite db\":\n\n1. SQLite\n   https://sqlite.org/\n   Small. Fast."
        );
    }

    #[test]
    fn E18_C7_web_access_is_off_by_default_and_then_offers_no_tools() {
        assert_eq!(
            WebSettings::default(),
            WebSettings {
                enabled: false,
                searxng: String::new()
            }
        );
        let http = FakeHttp::default();
        let web = web_with(http.clone(), WebSettings::default(), HashMap::new());
        assert!(web.definitions().is_empty());
        let refused = web.call(FETCH_TOOL, &json!({ "url": "https://example.com/" }));
        assert!(refused.unwrap().unwrap_err().contains("Web access is off"));
        assert!(web.call("ssh", &json!({})).is_none());
        assert!(http.sent().is_empty());
    }

    #[test]
    fn E18_C7_turned_on_it_offers_both_tools_and_keeps_the_setting_in_a_file() {
        let directory = std::env::temp_dir().join(format!("web-settings-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&directory).unwrap();
        let path = directory.join("web-settings.json");
        let web = WebAccess::open(path.clone());
        assert!(web.definitions().is_empty());
        web.save(WebSettings {
            enabled: true,
            searxng: " https://search.example/ ".into(),
        })
        .unwrap();
        let names: Vec<String> = web
            .definitions()
            .into_iter()
            .map(|tool| tool.name)
            .collect();
        assert_eq!(names, [FETCH_TOOL, SEARCH_TOOL]);

        let reopened = WebAccess::open(path);
        assert_eq!(
            reopened.settings(),
            WebSettings {
                enabled: true,
                searxng: "https://search.example".into()
            }
        );
        assert!(
            reopened
                .save(WebSettings {
                    enabled: true,
                    searxng: "search.example".into()
                })
                .is_err()
        );
        std::fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn E18_C7_a_call_without_its_argument_is_explained() {
        let web = web(FakeHttp::default());
        let missing = web.call(SEARCH_TOOL, &json!({})).unwrap().unwrap_err();
        assert_eq!(missing, "The \"query\" argument is missing.");
    }
}
