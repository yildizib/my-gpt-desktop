# my-gpt-desktop

A lightweight desktop chat client for ChatGPT and Claude, built with Tauri v2. Sign in with your own accounts, chat in one place, and extend it with TypeScript plugins.

> Status: idea / planning. Nothing is implemented yet. See [docs/brainstorm/](docs/brainstorm/).

## What it is

A plain chat app, like the ChatGPT desktop app, that talks to both OpenAI and Anthropic. Chats can stand alone or live inside a project. Anything beyond chat (SSH, MCP, security tooling) comes from plugins, so the core stays small.

## What it solves

- **One client for two providers.** No switching between apps.
- **Your accounts first.** OAuth sign-in is the primary way to connect; API keys are the fallback.
- **Sensitive data stays local.** A security plugin can mask values (emails, IPs, hostnames) before a message leaves your machine and put the real values back when the answer arrives.
- **Stays lightweight.** Chat is the core. Everything else is opt-in.

## Main ideas

- **Projects and chats.** Chats can be standalone or grouped in a project; pin and tag to organize.
- **Chat lifecycle.** Every turn runs through defined stages (input, request, stream, tool call, render, save). Plugins hook into these stages, which is what makes masking and unmasking possible, including in streamed answers.
- **Plugins in TypeScript.** Isolated, permission-based. First planned plugins: PII masker, SSH, MCP, audit log.
- **Local-first.** Chats are stored in a local SQLite database; tokens live in the OS keychain.

## Planned settings

OpenAI OAuth, OpenAI API key, Claude OAuth, Claude API key.

## Tech

Tauri v2 (Rust core), React + Vite + TypeScript, SQLite. macOS first; Windows and Linux later.

## Project workflow

This project follows the devflow kit. Start with [AGENTS.md](AGENTS.md).

---

## Türkçe

Tauri v2 ile yazılan, ChatGPT ve Claude için hafif bir masaüstü sohbet istemcisi. Kendi hesaplarınla giriş yapar, tüm konuşmalarını tek yerde yürütür ve TypeScript eklentileriyle genişletirsin.

> Durum: fikir / planlama aşamasında. Henüz bir şey geliştirilmedi. Bkz. [docs/brainstorm/](docs/brainstorm/).

### Nedir

ChatGPT masaüstü uygulaması gibi sade bir sohbet uygulaması. Hem OpenAI hem Anthropic ile konuşur. Sohbetler bağımsız olabilir ya da bir projenin içinde yer alabilir. Sohbetin ötesindeki her şey (SSH, MCP, güvenlik araçları) eklentilerle gelir, böylece çekirdek küçük kalır.

### Neyi çözer

- **İki sağlayıcı, tek istemci.** Uygulamalar arasında geçiş yapmak gerekmez.
- **Önce kendi hesapların.** Bağlanmanın birincil yolu OAuth girişi, API anahtarı yedek yoldur.
- **Hassas veri yerelde kalır.** Bir güvenlik eklentisi, mesaj makineden çıkmadan önce değerleri (e-posta, IP, sunucu adı) maskeleyebilir. Cevap gelince gerçek değerleri geri koyar.
- **Hafif kalır.** Çekirdek sadece sohbettir. Gerisi isteğe bağlıdır.

### Ana fikirler

- **Projeler ve sohbetler.** Sohbetler bağımsız olabilir ya da projede gruplanır. Sabitleme ve etiketle düzenlenir.
- **Sohbet yaşam döngüsü.** Her tur belirli aşamalardan geçer (girdi, istek, akış, araç çağrısı, gösterim, kayıt). Eklentiler bu aşamalara bağlanır. Maskeleme ve geri çevirme, akışla gelen cevaplarda bile böyle mümkün olur.
- **TypeScript eklentileri.** İzole ve izin tabanlı. Planlanan ilk eklentiler: PII maskeleyici, SSH, MCP, denetim kaydı.
- **Önce yerel.** Sohbetler yerel SQLite veritabanında tutulur, token'lar işletim sisteminin anahtar zincirinde durur.

### Planlanan ayarlar

OpenAI OAuth, OpenAI API anahtarı, Claude OAuth, Claude API anahtarı.

### Teknoloji

Tauri v2 (Rust çekirdek), React + Vite + TypeScript, SQLite. Önce macOS, sonra Windows ve Linux.

### Çalışma yöntemi

Proje devflow kitini izler. [AGENTS.md](AGENTS.md) dosyasından başla.
