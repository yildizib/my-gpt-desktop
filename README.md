# my-gpt-desktop

A lightweight desktop chat client for ChatGPT, built with Tauri v2. Sign in with your own account, chat in one place, and keep private data on your machine: values such as names, emails, IPs and secrets are masked before a message leaves the computer and put back when the answer arrives.

> Status: in development. Installers for macOS, Linux and Windows are built on every GitHub release (unsigned). Gemini and Claude are built but hidden until they are checked against real accounts.

Project site: https://ibrahimyildiz.dev/my-gpt-desktop/

## What it does

- **Chat.** Projects, nested folders (drag and drop), standalone chats, pinning and coloured tags, streaming answers, model and project pickers, light and dark themes.
- **Your account first.** Sign in with ChatGPT (OAuth) or use an API key. Tokens and keys live in the system keychain (macOS Keychain, Windows Credential Manager, Linux Secret Service).
- **Private data stays local.** A code filter and an editable list of masking rules replace values with placeholders such as `<EMAIL_1>` before the request; answers are unmasked on screen as they stream. "What the model received" shows exactly what was sent. Swear words can be blanked out with `***` and are never restored.
- **A local helper.** With [Ollama](https://ollama.com) installed, a local model can find more private values (an editable instruction tells it what to look for) and can run chosen tasks so they never leave the machine.
- **Documents.** Attach PDF, Word, Excel, text and image files. Before a send, the text of each file is checked on this computer (rules and the local model) and a dialog lists what was found: cancel, send as it is, or mask and send. Images are read by a local vision model when there is one. Scanned PDFs are reported as not checked (no OCR yet).
- **Export.** Save a chat as Markdown or JSON, or a folder or project as a ZIP with its structure and a manifest. Exports are masked by default; a raw export is a deliberate choice with a warning.
- **Rich answers.** Highlighted code with a copy button, tables, math (LaTeX), Mermaid diagrams and sandboxed HTML previews. Math, diagrams, HTML and markdown blocks have a Code / Preview switch. Everything is drawn locally; nothing is loaded from the network.
- **Built-in tools.** SSH commands on hosts you list (agent, key or password login), tools from MCP servers (stdio and HTTP), and web access (read a public page, search with DuckDuckGo or your own SearXNG; off until you turn it on). Every call needs your approval, and the model only sees masked values and host numbers. Web tools send the model's words with placeholders, never your real values.
- **Local-first.** Chats are stored in a local SQLite database.

## Install

**macOS and Linux (x86_64):** one command installs the latest release (macOS to `/Applications`, Linux as an AppImage in `~/.local/bin`):

```sh
curl -fsSL https://raw.githubusercontent.com/yildizib/my-gpt-desktop/main/install.sh | sh
```

**Windows, or if you prefer a package:** download the installer (`.exe`, `.msi`, `.deb`, `.rpm`) from the [latest release](https://github.com/yildizib/my-gpt-desktop/releases/latest).

The builds are not signed yet, so your system will warn before the first start.

The script picks the file for your machine (`uname`): Apple silicon or Intel `.dmg`, or the Linux x86_64 AppImage. Other systems are refused with a message. Run it with `MYGPT_DRY_RUN=1` in front of `sh` to only print the download link.

## Develop

Needs Node 22, pnpm 11, Rust (stable) and the [Tauri prerequisites](https://tauri.app/start/prerequisites/) for your system.

```sh
pnpm install
pnpm tauri dev          # run the app
pnpm test:quick         # fast frontend tests
pnpm test:screen        # Playwright screen tests (mocked backend)
(cd src-tauri && cargo nextest run)
```

## Releases

Publishing a release on GitHub runs `.github/workflows/release.yml`, which builds macOS (Apple silicon and Intel), Linux and Windows installers and attaches them to that release. It can also be started by hand for an existing tag. Until that workflow has finished (about 20 minutes), the new release has no files and `install.sh` stops with "could not find a matching file".

## Tech

Tauri v2 (Rust core), React + Vite + TypeScript, SQLite, KaTeX and Mermaid for answers.

## Project workflow

This project follows the devflow kit. Start with [AGENTS.md](AGENTS.md). Decisions are recorded in [docs/architecture/adr/](docs/architecture/adr/).

---

## Türkçe

Tauri v2 ile yazılan, ChatGPT için hafif bir masaüstü sohbet istemcisi. Kendi hesabınla giriş yaparsın, özel veriler makinende kalır: isim, e-posta, IP ve sırlar mesaj çıkmadan önce maskelenir, cevap gelince geri konur.

> Durum: geliştirme aşamasında. Her GitHub sürümünde macOS, Linux ve Windows için (imzasız) kurulum dosyaları üretilir. Gemini ve Claude hazır ama gerçek hesaplarla denenene kadar gizli.

Proje sitesi: https://ibrahimyildiz.dev/my-gpt-desktop/

### Neler yapar

- **Sohbet.** Projeler, iç içe klasörler (sürükle bırak), bağımsız sohbetler, sabitleme ve renkli etiketler, akan cevaplar, model ve proje seçici, açık ve koyu tema.
- **Önce kendi hesabın.** ChatGPT ile giriş (OAuth) ya da API anahtarı. Token ve anahtarlar sistemin anahtar deposunda durur (macOS Anahtar Zinciri, Windows Kimlik Bilgisi Yöneticisi, Linux Secret Service).
- **Özel veri yerelde kalır.** Bir kod filtresi ve düzenlenebilir maskeleme kuralları, istekten önce değerleri `<EMAIL_1>` gibi yer tutuculara çevirir. Cevap akarken ekranda geri çevrilir. "Modelin aldığı" görünümü tam olarak neyin gönderildiğini gösterir. Küfürler `***` ile silinebilir ve asla geri gelmez.
- **Yerel yardımcı.** [Ollama](https://ollama.com) kuruluysa yerel bir model daha fazla özel değer bulabilir (ne arayacağını düzenlenebilir bir yönerge söyler) ve seçilen işleri makineden çıkmadan yapabilir.
- **Belgeler.** PDF, Word, Excel, metin ve resim dosyaları eklenir. Gönderimden önce her dosyanın metni bu bilgisayarda (kurallar ve yerel model) taranır ve bir pencere bulunanları listeler: iptal, olduğu gibi gönder ya da maskele ve gönder. Yerel görüntü modeli varsa resimler onunla okunur. Taranmış PDF'ler "kontrol edilemedi" olarak bildirilir (henüz OCR yok).
- **Dışa aktarma.** Bir sohbet Markdown ya da JSON, bir klasör ya da proje yapısı ve manifestiyle ZIP olarak kaydedilir. Dışa aktarma varsayılan olarak maskelidir; ham dışa aktarma uyarılı, bilinçli bir seçimdir.
- **Zengin cevaplar.** Renkli kod ve kopyala düğmesi, tablolar, matematik (LaTeX), Mermaid diyagramları ve korumalı HTML önizlemesi. Matematik, diyagram, HTML ve markdown bloklarında Kod / Önizleme anahtarı vardır. Her şey yerelde çizilir, ağdan bir şey yüklenmez.
- **Yerleşik araçlar.** Listendeki sunucularda SSH komutları (agent, anahtar ya da parola ile giriş), MCP sunucularının araçları (stdio ve HTTP) ve web erişimi (herkese açık bir sayfayı okuma, DuckDuckGo ya da kendi SearXNG adresinle arama; sen açana kadar kapalı). Her çağrı onayına bağlıdır; model yalnızca maskeli değerleri ve sunucu numaralarını görür. Web araçları modelin yazdığını yer tutucularla gönderir, gerçek değerlerini asla göndermez.
- **Önce yerel.** Sohbetler yerel SQLite veritabanında tutulur.

### Kurulum

**macOS ve Linux (x86_64):** tek komut son sürümü kurar (macOS'ta `/Applications` içine, Linux'ta AppImage olarak `~/.local/bin` içine):

```sh
curl -fsSL https://raw.githubusercontent.com/yildizib/my-gpt-desktop/main/install.sh | sh
```

Betik makinene uygun dosyayı seçer: Apple silikon ya da Intel `.dmg`, ya da Linux x86_64 AppImage. Yalnızca indirme linkini görmek için `sh` önüne `MYGPT_DRY_RUN=1` yaz.

**Windows ya da paket tercih edenler:** kurulum dosyasını (`.exe`, `.msi`, `.deb`, `.rpm`) [son sürümden](https://github.com/yildizib/my-gpt-desktop/releases/latest) indir.

Sürümler henüz imzalı değil, bu yüzden sistemin ilk açılışta uyarı verir.

### Geliştirme

Node 22, pnpm 11, Rust (stable) ve sistemin için [Tauri gereksinimleri](https://tauri.app/start/prerequisites/) gerekir. Komutlar yukarıdaki "Develop" bölümünde.

### Sürümler

GitHub'da bir sürüm yayınlanınca `.github/workflows/release.yml` çalışır; macOS (Apple silikon ve Intel), Linux ve Windows kurulum dosyalarını üretip o sürüme ekler. Var olan bir etiket için elle de başlatılabilir. Bu iş bitene kadar (yaklaşık 20 dakika) yeni sürümde dosya olmaz ve `install.sh` "could not find a matching file" diyerek durur.

### Teknoloji

Tauri v2 (Rust çekirdek), React + Vite + TypeScript, SQLite; cevaplar için KaTeX ve Mermaid.

### Çalışma yöntemi

Proje devflow kitini izler. [AGENTS.md](AGENTS.md) dosyasından başla. Kararlar [docs/architecture/adr/](docs/architecture/adr/) altındadır.
