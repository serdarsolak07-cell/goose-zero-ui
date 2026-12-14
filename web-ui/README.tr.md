# goose web UI

[goose](https://github.com/block/goose) için tarayıcıdan çalışan bir arayüz: `goose serve` sürecini ACP
üzerinden yönetir; üstüne gelişmiş bir ayarlar paneli, uzantı/MCP yönetimi, ajan ve bellek araçları ve
iki dilli (Türkçe / İngilizce) bir arayüz ekler.

Tasarım dili **Linear** sisteminden uyarlanmıştır (koyu `#010102` kanvas, lavanta `#5e6ad2` aksan,
ölçülü hairline kenarlıklar).

- İngilizce doküman: [README.md](README.md)

```
tarayıcı  ──HTTP/WS──▶  web-ui/server.js  ──ACP (WebSocket üzerinden JSON-RPC)──▶  goose serve  ──▶  goose çalışma zamanı
```

---

## 1. Ne nedir

| Katman | Dosya | Görevi |
|---|---|---|
| Arayüz | `web-ui/public/index.html`, `styles.css`, `app.js`, `i18n.js` | Sohbet akışı, yazı alanı, ayarlar paneli, seçiciler, TR/EN çevirileri |
| Sunucu | `web-ui/server.js` | Express REST API, tarayıcıya WebSocket yayını, ACP istemcisi, `goose serve` süreç yönetimi |
| Başlatıcılar | `start.sh` / `stop.sh`, `start.ps1` / `stop.ps1` | Arka planda başlatma, sağlık bekleme, tarayıcı açma, temiz durdurma |
| Kurulum | `install.sh`, `install.ps1` | Önkoşul denetimi, bağımlılık kurulumu, goose derleme, kısayollar, systemd birimi |
| goose | `target/release/goose` veya `PATH`'teki `goose` | Asıl ajan çalışma zamanı (burada `goose 1.63.0`) |

`server.js` gerektiğinde `goose serve --host 127.0.0.1 --port <boş port>` sürecini kendisi başlatır,
`ws://127.0.0.1:<acpPort>/acp` adresine `X-Secret-Key` başlığıyla bağlanır (anahtarsız 401) ve ACP
bildirimlerini `/ws` üzerinden tüm tarayıcılara dağıtır.

**Portlar otomatik seçilir.** Web arayüzü `7331`'den, ACP sunucusu `3284`'ten başlayarak boş port
arar; dolu olanları atlar. Böylece iki kopya yan yana, ayar değiştirmeden çalışabilir.

---

## 2. Gereksinimler

| Gereksinim | Not |
|---|---|
| Node.js ≥ 20 | `node -v`; kurulum betikleri kurabilir (`--install-deps` / `-InstallDeps`) |
| npm | Node ile gelir |
| goose ikilisi | Önce `target/release/goose` (Windows'ta `goose.exe`), sonra `target/debug`, sonra `PATH`. Yoksa kurulum betiği `cargo build --release -p goose-cli --bin goose` ile derler |
| Rust araç zinciri | yalnızca goose'u kaynaktan derlemek için gerekir |
| Linux / macOS / Windows | Linux ve macOS bash betikleri, Windows PowerShell + `.cmd` sarmalayıcıları kullanır |

İsteğe bağlı servisler çalışma anında taranır, zorunlu değildir: FreeLLMAPI (`127.0.0.1:3001`),
Unsloth Studio (`localhost:8888`), Ollama (`11434`), LM Studio (`1234`), llama.cpp (`8081`).

---

## 3. Kurulum

### Linux / macOS

```bash
cd web-ui
./install.sh                  # bağımlılıklar, goose ikilisi, kısayollar
./install.sh --install-deps   # eksik Node.js / Rust'ı da kurmayı dene (apt, dnf, pacman, zypper, apk, brew)
./install.sh --service        # systemd --user birimi: girişte (linger ile giriş öncesinde de) başlar
./install.sh --check          # hiçbir şeyi değiştirmeden ortam raporu
./install.sh --start          # kurulumdan hemen sonra başlat
./install.sh --uninstall      # kısayolları ve servis birimini kaldır (data/ korunur)
```

Kurulum; masaüstü kaydı (`~/.local/share/applications/goose-web-ui.desktop`), masaüstü klasörüne
kopya, ikon ve `~/.local/bin/goose-web-ui` bağlantısını oluşturur. Tüm yollar `web-ui` klasörünün
gerçekte bulunduğu yerden türetilir; sabit dizin yoktur.

### Windows

```bat
cd web-ui
install.cmd                  REM bağımlılıklar, goose ikilisi, Masaüstü + Başlat menüsü kısayolları
install.cmd -InstallDeps     REM Node.js LTS / Rust eksikse winget ile kurar
install.cmd -Check
install.cmd -Start
install.cmd -Uninstall
```

`start.cmd` ve `stop.cmd` çift tıklanabilir. `start.ps1` Node'u gizli pencerede başlatır,
`data\webui.log` ve `data\webui.err.log` dosyalarını yazar.

### systemd --user (Linux)

`./install.sh --service` şu birimi yazar: `~/.config/systemd/user/goose-web-ui.service`

```ini
[Service]
Type=simple
WorkingDirectory=<web-ui>
ExecStart=<node tam yolu> server.js
Restart=on-failure
RestartSec=3
```

`enable --now` çalıştırılır, `loginctl enable-linger` denenir (böylece giriş yapmadan da başlar) ve
bundan sonra `start.sh` / `stop.sh` otomatik olarak `systemctl --user start|stop` kullanır; denetimsiz
ikinci bir örnek açılmaz.

```bash
systemctl --user status goose-web-ui
journalctl --user -u goose-web-ui -f
```

---

## 4. Çalıştırma

```bash
./web-ui/start.sh            # arka planda başlat, boş portu seç, tarayıcıyı aç
NO_OPEN=1 ./web-ui/start.sh  # tarayıcıyı açmadan
PORT=7400 ./web-ui/start.sh  # belirli bir web portunu tercih et (doluysa sıradakine geçer)
./web-ui/stop.sh             # durdur (pid dosyası → port sahibi → systemd birimi)

cd goose-main && ./run.sh web   # repo kökünden eşdeğer giriş noktası

cd web-ui && npm install && npm start   # ön planda, günlükler terminale
```

`start.sh` idempotenttir: bu klasörden çalışan bir örnek varsa yalnızca adresi yazar ve tarayıcıyı
açar. Portu **başka** bir kopya tutuyorsa yine başlar ve sıradaki boş portu alır. Örnek denetimi
`/api/health` içindeki `dir` parmak iziyle yapılır; iki ayrı kopya birbirini durduramaz.

Çalışma anı dosyaları:

| Yol | İçerik |
|---|---|
| `web-ui/data/settings.json` | gizli anahtar, ACP portu, çalışma dizini, onay modu, arayüz dili, ek modeller (izin `600`) |
| `web-ui/data/webui.pid` | çalışan sunucunun pid'i |
| `web-ui/data/webui.log` | başlatıcı günlüğü, duyurulan adres de burada |

Sağlık kontrolü: `curl -sf http://127.0.0.1:7331/api/health` →
`{"ok":true,"acp":true,"goosePort":3284,"dir":"/yol/web-ui"}`.

---

## 5. Arayüz dili (TR / EN)

Arayüzün tamamı iki dillidir. İki yol var:

- **Üst çubuktaki rozet** — model rozetinin yanındaki `TR` / `EN` düğmesi dili anında, sayfa
  yenilenmeden değiştirir.
- **Ayarlar → Genel → Arayüz dili** — `Türkçe` / `English` seçimi.

Seçim `localStorage`'a yazılır (tarayıcı bazında, anında etkili) ve `data/settings.json` içindeki
`uiLang` alanına da işlenir; aynı makinede yeni bir tarayıcı sunucudaki değeri izler.

Uygulama: `public/i18n.js` içinde Türkçe→İngilizce sözlük (300+ kayıt), bileşik metinler için kural
kalıpları, dinamik içeriği çeviren bir `MutationObserver` ve `GooseI18n.setLang/toggle/getLang` API'si
bulunur. Her düğümün özgün metni saklandığı için Türkçeye dönüş kaynak metni birebir geri getirir.
goose'un kendi ürettiği içerik (uzantı açıklamaları, ajan dosyaları, yetenekler, model adları)
bilinçli olarak kendi dilinde bırakılır; ayrıca sunucu, prompt'a eklediği öz-denetim metnini de
seçilen dile göre yazar.

---

## 6. Ayarlar paneli

Dokuz sekme; tamamı aşağıdaki REST API'siyle beslenir.

| Sekme | Ne yönetir |
|---|---|
| **Genel** | Arayüz dili, varsayılan sağlayıcı ve model (sağlayıcı listesi + serbest model kimliği), goose gizli deposuna yazılan API anahtarları, özel sağlayıcı oluşturma (OpenAI/Anthropic uyumlu adres + anahtar + model listesi), yeni sohbetlerin çalışma dizini |
| **Model ve bağlam** | Varsayılan onay modu, düşünme yoğunluğu (off → low → medium → high → max; test-time compute), öz-denetim anahtarı, otomatik özetleme anahtarı, özetleme eşiği (bağlamın yüzdesi), açıklayıcı kartlar |
| **Uzantılar ve MCP** | Platform uzantılarını ve MCP sunucularını kurar/kaldırır, `enabled` durumunu değiştirir, `stdio` veya HTTP MCP sunucusu ekler; tek tıkla kurulabilen 8 sunuculuk katalog (Filesystem, Memory, Git, Fetch, SQLite, Sequential Thinking, Time, GitHub) |
| **Ajanlar** | `.goose/agents/*.md` (+ `.claude/agents`, `.agents/agents`) listesi ve YAML ön bilgisi (`name`, `description`) + talimat gövdesiyle yeni ajan dosyası oluşturma |
| **Bellek** | `MEMORY.md` düzenleme, "Bu sohbeti hafızaya işle" (ayrı bir goose oturumunda kalıcı kararları/komutları/tuzakları birleştirir, en fazla 80 satır), Chat Recall anahtarı |
| **Araç izinleri** | Çalışma zamanının sunduğu tüm araçlar; her zaman izin ver / sor / asla listeleri `~/.config/goose/permission.yaml` dosyasına yazılır |
| **Komutlar ve promptlar** | Sistem prompt şablonları (görüntüle, düzenle, varsayılana dön) ve eğik çizgi komut referansı |
| **Bağlantı** | Web arayüzü adresi, ACP portu, goose sürümü, goose ikili yolu, çalışma dizini, goose sunucusunu yeniden başlat düğmesi |
| **Hakkında** | Mimari notu, sürümler, klavye kısayolları (Ctrl/Cmd+K yeni sohbet, Enter gönder, Shift+Enter yeni satır, `/` komutlar, Esc ayarları kapat) |

### Sohbet yüzeyi

Akış halinde yanıtlar, katlanabilir düşünme blokları, girdi/çıktı/diff gösteren araç kartları, plan
listeleri, token sayacı, `+` dosya/klasör ekleme seçicisi (gezinilebilir, çoklu seçim, klasör ekleme),
eğik çizgi komut açılır listesi, `@ajan` açılır listesi, oturum menüsü (yeniden adlandır, özetle,
Markdown/JSON dışa aktar, sil), yanıtlanınca tek satıra katlanan izin kartları ve aranabilir
sağlayıcı/model seçici açan model rozeti.

---

## 7. Dört yetenek alanı

**1) Test-time compute / akıl yürütme.** Üst çubuktaki yoğunluk rozeti veya Model sekmesi;
`gooseThinkingEffort` tercihi olarak saklanır, model destekliyorsa `thinking_effort` oturum seçeneği
olarak uygulanır. Öz-denetim anahtarı her mesaja *yanıtı vermeden önce çözümünü doğrula* talimatı
ekler. Akıl yürütme akışı "düşünüyor" bloklarında canlı görünür.

**2) Model Context Protocol (MCP).** Uzantılar sekmesi ve katalog; kurulan araçlar bir sonraki turda
izin listesinde görünür.

**3) Çok ajanlı yapı.** `@ad` mention'ları ajan dosyalarına çözülür; Summon uzantısı açıkken ajanlar
bağımsız bağlamda görev devralır, bu da paralel parçalara bölmeyi pratik kılar.

**4) Hafıza pekiştirme.** `MEMORY.md` bilinçli olarak birleştirilerek yazılır (körlemesine eklenmez),
`CONTEXT_FILE_NAMES` içine kaydedilir (yeni oturumlar bağlam dosyası olarak okur) ve bağlam
özetlemesinden bağımsız kalıcıdır.

---

## 8. HTTP API

| Yöntem ve yol | Amaç |
|---|---|
| `GET /api/health` | `ok`, `acp`, `goosePort`, `dir` parmak izi |
| `GET /api/state` | sürümler, portlar, cwd, mod, öz-denetim, `uiLang`, varsayılanlar, yapılandırma |
| `GET /api/sessions`, `POST /api/sessions` | oturum listesi / oluşturma |
| `POST /api/sessions/:id/load` | oturumu yeniden oynatma |
| `POST /api/sessions/:id/message` | istem gönderme (olaylar `/ws` üzerinden) |
| `POST /api/sessions/:id/cancel` | turu durdurma |
| `POST /api/sessions/:id/compact` | bağlamı şimdi özetleme |
| `POST /api/sessions/:id/config` | oturum yapılandırma seçeneği (mod, model…) |
| `POST /api/sessions/:id/rename`, `DELETE /api/sessions/:id` | yeniden adlandırma / silme |
| `GET /api/sessions/:id/export` | Markdown veya JSON dışa aktarma |
| `POST /api/permission` | izin isteğini yanıtlama |
| `ALL /api/settings` | çalışma dizini, onay modu, öz-denetim, `uiLang` |
| `/api/models`, `/api/models/discover`, `/api/models/local` | model listeleri, sağlayıcı keşfi, lokal tarama |
| `/api/secrets`, `/api/providers`, `/api/providers/custom` | gizli anahtarlar ve sağlayıcılar |
| `/api/extensions`, `/api/extensions/enabled`, `/api/mcp/catalog` | uzantılar ve MCP |
| `/api/tools`, `/api/prompts`, `/api/commands`, `/api/agents` | araç, prompt, komut, ajan verisi |
| `/api/memory`, `/api/memory/consolidate`, `/api/memory/status` | bellek dosyası ve pekiştirme |
| `/api/fs` | ekleme seçicisi için dosya/klasör tarayıcı |
| `/api/preferences` | goose tercih deposu |
| `/api/goose/restart` | denetlenen `goose serve` sürecini yeniden başlatma |
| `WS /ws` | `hello`, `update`, `turn_start`, `turn_end`, `turn_error`, `permission`, `config`, `defaults` |

---

## 9. Durum nerede tutulur

| Yol | İçerik |
|---|---|
| `web-ui/data/settings.json` | web arayüzü tercihleri (`uiLang` dahil), ACP gizli anahtarı (izin `600`) |
| `~/.config/goose/config.yaml` | goose yapılandırması (`GOOSE_AUTO_COMPACT_THRESHOLD`, `GOOSE_THINKING_EFFORT`, `CONTEXT_FILE_NAMES`) |
| `~/.config/goose/secrets.yaml` | sağlayıcı API anahtarları (`FREELLM_API_KEY`, `CUSTOM_*_API_KEY`) |
| `~/.config/goose/custom_providers/*.json` | özel sağlayıcılar (adres, kimlik doğrulama, model listesi) |
| `~/.config/goose/permission.yaml` | her zaman izin ver / sor / asla araç listeleri |
| `~/.local/share/goose/sessions/sessions.db` | goose oturum deposu (CLI ile ortak) |
| `MEMORY.md` | proje belleği, istendiğinde pekiştirilir |

`data/settings.json` içindeki `secretKey` ile `GOOSE_SERVER__SECRET_KEY` aynı olmalıdır; eşleşmeyen
anahtarla `/acp` bağlantısı 401 alır.

---

## 10. Sorun giderme

| Belirti | Neden / çözüm |
|---|---|
| `HATA: Node.js 20+ gerekli` | Node'u yükseltin (`install.sh --install-deps`, `install.ps1 -InstallDeps`, nvm veya nodejs.org) |
| `goose ikilisi yok ve cargo bulunamadı` | goose'u derleyin: `cargo build --release -p goose-cli --bin goose` ya da Rust kurun |
| Arayüz açılıyor ama *goose bağlantısı yok* | `goose serve` başlamamış; `web-ui/data/webui.log` dosyasına bakın, sonra Bağlantı → yeniden başlat |
| `/acp` üzerinde 401 | `secretKey` uyuşmuyor; arayüzü yeniden başlatın (anahtarı yeniden dışa aktarır) |
| Port dolu | beklenen durum: arayüz sıradaki boş portu seçer; adresi günlükten okuyun |
| `start.sh` "zaten çalışıyor" diyor | aynı klasörden çalışan bir örnek var; `stop.sh` kullanın veya yazdırdığı adrese gidin |
| Model listesi boş | Ayarlar → Genel'den sağlayıcı/anahtar ekleyin ya da lokal sunucuya yönlendirin (FreeLLMAPI 3001, Ollama 11434) |
| Dil seçimi kalıcı olmuyor | `localStorage` engelli; Ayarlar → Genel → Arayüz dili yine de oturum içinde çalışır |
| ACP çerçevelerini görmek | sunucu ortamında `GOOSE_WEB_DEBUG=1` |

Sunucu yalnızca `127.0.0.1` dinler, kendini ağa açmaz.

---

## 11. Geliştirme

```bash
cd web-ui
node --check server.js && node --check public/app.js && node --check public/i18n.js
node server.js                 # ön planda; Ctrl+C goose serve sürecini de kapatır
bash -n start.sh stop.sh install.sh
pwsh -NoProfile -Command "Get-Content start.ps1 -Raw | New-Object System.Management.Automation.ScriptBlock | Out-Null"   # Linux'ta sözdizimi denetimi
```

Ön yüz dosyaları sade ES2020'dir — paketleyici ya da derleme adımı yoktur. Arayüze yeni bir Türkçe
metin eklediğinizde İngilizce karşılığını `public/i18n.js` içindeki `EN` sözlüğüne yazın.

---

## 12. Sistem nasıl çalışır: bellek, bağlam ve yetenekler

### Otomatik bağlam özetleme

| Ayar | Değer |
|---|---|
| Tetikleme | Kullanılan token, modelin bağlam penceresinin **%80**'ini geçince (`DEFAULT_COMPACTION_THRESHOLD = 0.8`) |
| Mutlak tavan | **225.000 token** (`DEFAULT_AUTO_COMPACT_TOKEN_LIMIT`); eşik = min(%80, 225.000 / pencere). Örn. 1M pencerede %22,5 |
| Parametreler | `GOOSE_AUTO_COMPACT_THRESHOLD`, `GOOSE_AUTO_COMPACT_TOKEN_LIMIT` (eşik ≤ 0 veya ≥ 1 → otomatik özetleme kapalı) |
| Web arayüzü | Ayarlar → kaydırıcı **%50–%95**, 5'er adım; sağ altta bağlam sayacı |
| Elle | “bağlamı özetle” düğmesi veya `/compact` |

Eşik aşıldığında goose konuşmayı özetler ve aynı turda devam eder. Kod: `crates/goose/src/context_mgmt/mod.rs`.

### MEMORY.md (kalıcı hafıza)

- **Otomatik değildir.** Yalnızca Ayarlar → **Bellek** sekmesindeki “hafızayı birleştir” düğmesiyle yazılır (`POST /api/memory/consolidate`).
- Açık oturumun dökümü alınır (en fazla 60.000 karakter), geçici bir oturumda modele verilir.
- Kurallar: yalnızca tekrar kullanılabilir bilgi; tekrarlar silinir, çelişkiler güncellenir; **en fazla 80 satır**; başlıklar `## Proje`, `## Komutlar`, `## Kararlar`, `## Tuzaklar`, `## Tercihler`; başka dosyaya dokunulmaz.
- Dosya çalışma dizinine yazılır ve `CONTEXT_FILE_NAMES` listesine eklenir; sonraki oturumlar otomatik okur. Bellek sekmesinden elle de düzenlenebilir.

### Yetenekler

- Dosya okuma, yazma ve düzenleme; dizin gezme
- Terminal komutları (bash / PowerShell), canlı çıktı
- PDF okuma, Word ve Excel okuma/yazma
- Grafik ve diyagram çizimi (çubuk, çizgi, harita, radar, sankey, treemap, donut, chord)
- Bilgisayar kontrolü (uygulama/klavye otomasyonu)
- 8 hazır MCP eklentisi: Filesystem, Memory, Git, Fetch (web sayfası getirme), SQLite, Sequential Thinking, Time, GitHub
- Cron ile zamanlanmış iş akışları (recipe; `goose schedule`)
- Alt ajanlara görev devretme (Summon), yapılacaklar listesi, geçmiş sohbet araması

> **Not:** Yerleşik bir **web arama** aracı yoktur. Web sayfası getirmek için Fetch MCP eklentisini etkinleştirin; arama için ayrı bir arama MCP sunucusu eklemek gerekir.
