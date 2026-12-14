/* goose web UI — çok dillilik (TR kaynak metinleri → EN) */
(function () {
  const STORAGE_KEY = 'goose.lang';

  const EN = {
    /* --- iskelet / index.html --- */
    'goose — web arayüzü': 'goose — web UI',
    'Yeni sohbet (Ctrl+K)': 'New chat (Ctrl+K)',
    'Sohbetler yükleniyor…': 'Loading chats…',
    Ayarlar: 'Settings',
    'bağlanıyor…': 'connecting…',
    Sohbetler: 'Chats',
    'Yeni sohbet': 'New chat',
    'Onay modu': 'Approval mode',
    model: 'model',
    Model: 'Model',
    'Çalışma dizini': 'Working directory',
    'Sohbet işlemleri': 'Chat actions',
    'Düşünme yoğunluğu (test-time compute)': 'Thinking effort (test-time compute)',
    'düşünme: off': 'thinking: off',
    "goose'a bir şey yazın — Enter gönderir, Shift+Enter yeni satır, / komutlar":
      'Write something to goose — Enter sends, Shift+Enter adds a line, / for commands',
    'Dosya veya klasör ekle': 'Attach a file or folder',
    'Bağlamı şimdi özetle': 'Compact context now',
    'bağlamı özetle': 'compact context',
    Durdur: 'Stop',
    Gönder: 'Send',
    'Gönder (Enter)': 'Send (Enter)',
    'goose web arayüzü, model davranışı, uzantılar ve izinler':
      'goose web UI, model behaviour, extensions and permissions',
    'Kapat (Esc)': 'Close (Esc)',
    Kapat: 'Close',
    'Model ekle': 'Add model',
    Yenile: 'Refresh',
    'Lokal tara': 'Scan local',
    'Elle model ekle': 'Add a model manually',
    'model kimliği (ör. gpt-4o-mini)': 'model id (e.g. gpt-4o-mini)',
    'bağlam (token, ör. 131072)': 'context (tokens, e.g. 131072)',
    görsel: 'vision',
    Ekle: 'Add',
    'Bağlama dosya veya klasör ekle': 'Attach files or folders to the context',
    '↑ üst dizin': '↑ parent folder',
    Git: 'Go',
    'Dosyaları seçin; birden fazla seçim yapabilirsiniz.': 'Select files; multiple selection is allowed.',
    'Bu klasörü ekle': 'Attach this folder',
    'Seçilenleri ekle': 'Attach selected',

    /* --- sekme adları --- */
    Genel: 'General',
    'Model ve bağlam': 'Model & context',
    'Uzantılar ve MCP': 'Extensions & MCP',
    'Uzantılar (MCP)': 'Extensions (MCP)',
    Uzantılar: 'Extensions',
    Ajanlar: 'Agents',
    Bellek: 'Memory',
    'Araç izinleri': 'Tool permissions',
    'Komutlar ve promptlar': 'Commands & prompts',
    Bağlantı: 'Connection',
    Hakkında: 'About',
    'Sağlayıcı ve model': 'Provider & model',
    'Arayüz dili / Interface language': 'Interface language',

    /* --- genel durum sözcükleri --- */
    'bağlı': 'connected',
    'bağlı değil': 'disconnected',
    'goose bağlı': 'goose connected',
    'bağlantı yok': 'no connection',
    'hazır': 'ready',
    'kapalı': 'off',
    Kapalı: 'Off',
    'açık': 'on',
    Açık: 'On',
    'çalışıyor': 'running',
    'kayıtlı': 'saved',
    'yanıtlandı': 'answered',
    'süre doldu': 'timed out',
    'şimdi': 'now',
    'Bugün': 'Today',
    'Dün': 'Yesterday',
    'Adsız sohbet': 'Untitled chat',
    'ayrıntı yok': 'no details',
    'Boş klasör.': 'Empty folder.',
    'seçilmedi': 'not selected',
    'model seçilmedi': 'no model selected',
    'varsayılan': 'default',
    'varsayılan model': 'default model',
    'tüm sağlayıcılar': 'all providers',
    'özel': 'custom',
    'özelleştirilmiş': 'custom',
    'Yükleniyor…': 'Loading…',
    'Yüklenemedi.': 'Failed to load.',
    'Başlatılıyor…': 'Starting…',
    'sohbet yükleniyor…': 'loading chat…',
    'düşünme': 'thinking',
    'düşük': 'low',
    'orta': 'medium',
    'yüksek': 'high',
    'azami': 'max',
    'Kopyala': 'Copy',
    'Kopyalandı': 'Copied',
    'klasör': 'folder',
    'dosya': 'file',
    'araç': 'tool',
    'Araç': 'Tool',
    'Tür': 'Type',
    'Açıklama': 'Description',
    'değer': 'value',
    'uzantı': 'extension',
    'İzin': 'Permission',
    'çıktı': 'output',
    'taşıma': 'transport',
    'düzenleme': 'edit',
    'kaldır': 'remove',
    'Kaldır': 'Remove',
    'Dışa aktarıldı.': 'Exported.',
    'Sıfırlandı.': 'Reset.',
    'Yeniden adlandır': 'Rename',
    'Yeniden adlandırıldı.': 'Renamed.',
    'Sohbet adı:': 'Chat name:',
    'özet': 'summary',
    'Özetleme başlatıldı.': 'Compaction started.',
    'Bağlam özetleniyor…': 'Compacting context…',
    'Bağlamı özetle': 'Compact context',
    'Bağlam özetlendi — goose kaldığı yerden devam ediyor.':
      'Context compacted — goose keeps going from where it left off.',

    /* --- butonlar / kartlar --- */
    Kaydet: 'Save',
    'Varsayılan olarak kaydet': 'Save as default',
    'Varsayılana dön': 'Reset to default',
    'Eşiği kaydet': 'Save threshold',
    'API anahtarını kaydet': 'Save API key',
    'Ajan dosyası oluştur': 'Create agent file',
    'Sağlayıcı oluştur': 'Create provider',
    'Sağlayıcı ekle (API)': 'Add provider (API)',
    'Yeni / güncelle': 'New / update',
    'Uzantı ekle': 'Add extension',
    'Yeni MCP uzantısı': 'New MCP extension',
    'goose sunucusunu yeniden başlat': 'Restart the goose server',
    'Bu sohbeti hafızaya işle': 'Consolidate this chat into memory',
    'Model seç': 'Select model',
    'Markdown olarak dışa aktar': 'Export as Markdown',
    'JSON olarak dışa aktar': 'Export as JSON',

    /* --- genel sekmesi --- */
    'API anahtarları': 'API keys',
    'API anahtarı': 'API key',
    'API anahtarı (opsiyonel)': 'API key (optional)',
    'ANAHTAR_ADI (ör. GROQ_API_KEY)': 'KEY_NAME (e.g. GROQ_API_KEY)',
    'Kayıtlı anahtarlar': 'Saved keys',
    'Henüz anahtar yok.': 'No keys yet.',
    'Bulut sağlayıcıların anahtarlarını goose gizli deposuna ekleyin. Ad olarak sağlayıcının beklediği ortam değişkenini kullanın (ör. ANTHROPIC_API_KEY).':
      'Add cloud provider keys to the goose secret store. Use the environment variable name the provider expects (e.g. ANTHROPIC_API_KEY).',
    'Sağlayıcı adı (ör. Groq)': 'Provider name (e.g. Groq)',
    'Sağlayıcı adı ve API adresi gerekli.': 'Provider name and API URL are required.',
    'Anahtar adı ve değeri gerekli.': 'Key name and value are required.',
    'modeller, virgülle (ör. llama-3.3-70b-versatile)': 'models, comma separated (e.g. llama-3.3-70b-versatile)',
    'Bu sağlayıcı için eklediklerin': 'What you added for this provider',
    'Yeni bir bulut sağlayıcıyı OpenAI/Anthropic uyumlu uç noktası ve anahtarıyla tanımlayın; model listesi hemen seçicide görünür.':
      'Define a new cloud provider with an OpenAI/Anthropic compatible endpoint and key; its models show up in the picker right away.',
    'goose yeni sohbetlerde bu sağlayıcı ve modeli kullanır. Model alanına listede olmayan bir kimlik de yazabilirsiniz.':
      'goose uses this provider and model for new chats. You can also type a model id that is not in the list.',
    'Sağlayıcı model listesi güncellendi.': 'Provider model list refreshed.',
    'Sağlayıcı model listesi alınamadı: ': 'Could not fetch the provider model list: ',
    'Sağlayıcı canlı model listesi döndürmedi. Aşağıdan elle ekleyebilirsin.':
      'The provider did not return a live model list. You can add models manually below.',
    'Varsayılan sağlayıcı ve model kaydedildi.': 'Default provider and model saved.',
    'Sağlayıcı oluşturuldu: ': 'Provider created: ',
    'Çalışma alanı': 'Workspace',
    'Yeni sohbetler bu dizinde başlar.': 'New chats start in this folder.',
    'Çalışma dizini kaydedildi.': 'Working directory saved.',
    'Önce bir sağlayıcı seçin.': 'Select a provider first.',
    'Önce sağlayıcı seçin.': 'Select a provider first.',
    'Sağlayıcı seçilmedi': 'No provider selected',
    'Sağlayıcı seçilmemiş. Ayarlar → Sağlayıcı ve model bölümünden seçin.':
      'No provider selected. Pick one in Settings → Provider & model.',
    'Sağlayıcı: ': 'Provider: ',

    /* --- model / bağlam sekmesi --- */
    'Test-time compute / öz-denetim': 'Test-time compute / self-check',
    'Düşünme yoğunluğu': 'Thinking effort',
    'Destekleyen modellerde akıl yürütme bütçesini belirler (off → max). Model desteklemiyorsa yok sayılır.':
      'Sets the reasoning budget on models that support it (off → max). Ignored when the model does not support it.',
    'Bağlam dolunca özetle ve devam et': 'Compact and continue when context fills up',
    'otomatik özetleme açık': 'auto-compaction on',
    'Özetleme eşiği (bağlamın yüzdesi)': 'Compaction threshold (percent of context)',
    'Bağlam yönetimi nasıl çalışır?': 'How does context management work?',
    'Varsayılan onay modu: yeni sohbetler ve mevcut sohbet bu modu kullanır.':
      'Default approval mode: new and current chats use this mode.',
    'auto — araçları otomatik onayla': 'auto — approve tools automatically',
    'approve — her araç için sor': 'approve — ask for every tool',
    'smart_approve — yalnızca hassas araçlar için sor': 'smart_approve — ask only for sensitive tools',
    'Bağlam %': 'Context ',
    ' dolu — eşik aşıldı, goose otomatik özetleyecek.': ' full — threshold exceeded, goose will compact automatically.',

    /* --- uzantılar / MCP --- */
    'Yetenek ekleyen MCP sunucuları ve yerleşik platform uzantıları. Değişiklikler yeni turlarda etkili olur.':
      'MCP servers and built-in platform extensions that add capabilities. Changes apply on new turns.',
    'Kayıtlı uzantı yok.': 'No extensions installed.',
    'MCP kataloğu': 'MCP catalog',
    'Tek tıkla yaygın MCP sunucularını ekleyin. Kurulumdan sonra araçlar yeni turlarda görünür.':
      'Add common MCP servers with one click. Their tools appear on new turns after install.',
    'Uzantı adı gerekli.': 'Extension name is required.',
    'Uzantı eklendi.': 'Extension added.',
    'Uzantı kaldırıldı.': 'Extension removed.',
    'uzantı adı (ör. design-md)': 'extension name (e.g. design-md)',
    ' uzantısı kaldırılsın mı?': ' extension should be removed?',
    'Chat Recall uzantısı': 'Chat Recall extension',
    'chatrecall uzantısı bulunamadı.': 'chatrecall extension not found.',
    'Chat Recall ': 'Chat Recall ',

    /* --- ajanlar --- */
    'Sohbette @ad ile çağırabileceğin bir alt ajan tanımla.': 'Define a sub-agent you can invoke with @name in chat.',
    'Henüz ajan tanımlı değil. Aşağıdan ilk ajanını oluştur.': 'No agents defined yet. Create your first one below.',
    'Ajan adı gerekli.': 'Agent name is required.',
    'ajan adı (ör. reviewer)': 'agent name (e.g. reviewer)',
    'kısa açıklama': 'short description',
    'Bu ajanın görev talimatları… (ör. “Kod değişikliklerini güvenlik, performans ve okunabilirlik açısından incele.”)':
      'This agent’s task instructions… (e.g. “Review code changes for security, performance and readability.”)',
    'Ajan oluşturuldu: ': 'Agent created: ',
    '• Ajan dosyası YAML ön bilgisi (': '• An agent file is YAML front matter (',
    ') + markdown talimat gövdesidir.': ') plus a markdown instruction body.',
    '• Sohbette ': '• Type ',
    ' yazınca öneri listesi çıkar; seçtiğinizde görev o ajana devredilir.':
      ' in the chat to see suggestions; picking one hands the task to that agent.',
    '• Ajanlar bağımsız bağlamda çalışır (summon/delegate); büyük işleri paralel parçalara bölmek için idealdir.':
      '• Agents run in an independent context (summon/delegate), ideal for splitting large jobs in parallel.',

    /* --- bellek --- */
    'Proje hafızası (MEMORY.md)': 'Project memory (MEMORY.md)',
    'Kalıcı bilgiler bu dosyada tutulur. goose, MEMORY.md dosyasını bağlam dosyası olarak okur; böylece her yeni sohbet geçmiş kararları bilir.':
      'Durable facts live in this file. goose reads MEMORY.md as a context file, so every new chat knows past decisions.',
    'MEMORY.md henüz yok. “Bu sohbeti hafızaya işle” ile oluşturabilir veya elle yazabilirsiniz.':
      'MEMORY.md does not exist yet. Create it with “Consolidate this chat into memory” or write it yourself.',
    'Hafıza dosyası kaydedildi.': 'Memory file saved.',
    'Hafıza güncellendi: MEMORY.md': 'Memory updated: MEMORY.md',
    'Hafıza işleniyor…': 'Consolidating memory…',
    'Hafıza çıkarımı başladı; bitince burada görünecek.': 'Memory extraction started; it will appear here when done.',
    'Hafıza işlemi başarısız: ': 'Memory consolidation failed: ',
    'Hafıza pekiştirme (memory consolidation) nasıl çalışır?': 'How does memory consolidation work?',
    '• Bağlam özetleme:': '• Context compaction:',
    ' Model ve bağlam sekmesindeki eşik ile uzun turlarda bağlam sıkıştırılır; MEMORY.md bundan bağımsız kalıcıdır.':
      ' with the threshold on the Model & context tab, long turns get compacted; MEMORY.md stays durable regardless.',
    '• Chat Recall:': '• Chat Recall:',
    ' geçmiş sohbetlerde arama ve oturum özeti yüklemeyi sağlar; açıksa goose “hatırla” tipi isteklerde eski konuşmaları tarar.':
      ' enables searching past chats and loading session summaries; when on, goose scans older conversations for recall-style requests.',

    /* --- izinler / araçlar --- */
    'Araç onayı': 'Tool approval',
    'goose bu aracı çalıştırmak için izin istiyor.': 'goose needs permission to run this tool.',
    'İzin ver': 'Allow',
    'Araç listesi alınamadı.': 'Could not fetch the tool list.',
    'Bir araç izin bekliyor — sohbete dönün.': 'A tool is waiting for approval — go back to the chat.',

    /* --- promptlar / komutlar --- */
    'Sistem prompt şablonları': 'System prompt templates',
    'goose’un davranışını belirleyen şablonlar. Değişiklikler yeni turlarda geçerli olur.':
      'Templates that shape goose’s behaviour. Changes apply on new turns.',
    'Şablon bulunamadı.': 'No template found.',
    ' varsayılan içeriğe dönsün mü?': ' should revert to its default content?',
    'Eğik çizgi komutları': 'Slash commands',
    'Sohbet kutusunda "/" yazınca önerilir.': 'Suggested when you type "/" in the chat box.',
    'Klavye kısayolları': 'Keyboard shortcuts',
    'gönder / yeni satır': 'send / new line',
    'komut önerileri': 'command suggestions',

    /* --- bağlantı --- */
    'Web arayüzü': 'Web UI',
    'goose sürümü': 'goose version',
    'goose ACP bağlantısı kurulamadı.': 'Could not connect to goose ACP.',
    'goose ACP bağlantısı kurulamadı veya oturum açılamadı.': 'Could not connect to goose ACP or open a session.',
    'goose bağlantısı yok — ACP sunucusu başlatılıyor olabilir.':
      'No goose connection — the ACP server may still be starting.',
    'Arayüz, goose ACP sunucusuna yerel WebSocket üzerinden bağlanır. Portlar doluysa boş olanı otomatik seçer.':
      'The UI connects to the goose ACP server over a local WebSocket. If ports are busy it picks a free one automatically.',
    'goose serve yeniden başladı (port ': 'goose serve restarted (port ',
    'goose hâlâ çalışıyor; önce durdurun.': 'goose is still running; stop it first.',

    /* --- model ekleme --- */
    'Bulut / sağlayıcı modelleri': 'Cloud / provider models',
    'Model bulunamadı. Aşağıdan model ekleyebilirsin.': 'No models found. You can add one below.',
    'Model kimliği gerekli.': 'Model id is required.',
    ' eklendi (': ' added (',
    'sağlayıcı dosyası': 'provider file',
    'arayüz listesi': 'UI list',
    'Çalışan lokal model sunucusu bulunamadı (Unsloth 8888, FreeLLMAPI 8080, Ollama 11434, LM Studio 1234).':
      'No local model server found (Unsloth 8888, FreeLLMAPI 3001, Ollama 11434, LM Studio 1234).',
    'canlı API': 'live API',

    /* --- sohbet / oturum --- */
    'Henüz sohbet yok.': 'No chats yet.',
    'Sohbet listesi alınamadı.': 'Could not fetch the chat list.',
    'Sohbet oluşturulamadı: ': 'Could not create the chat: ',
    'Sohbet yüklenemedi: ': 'Could not load the chat: ',
    'Bu sohbette henüz mesaj yok.': 'This chat has no messages yet.',
    'Bu sohbet kalıcı olarak silinsin mi?': 'Delete this chat permanently?',
    'Önce bir sohbet açın.': 'Open a chat first.',
    'Durdurma isteği gönderildi.': 'Stop request sent.',
    'gönder/yeni satır': 'send/new line',
    'Dizin açılamadı: ': 'Could not open the directory: ',
    'Durum alınamadı: ': 'Could not read the status: ',
    'Modeller alınamadı: ': 'Could not fetch models: ',
    'Gönderilemedi: ': 'Could not send: ',
    ' dosya seçildi.': ' file(s) selected.',
    ' gün': ' days',
    'değişiklik · ': 'change · ',
    'Düşünme yoğunluğu: ': 'Thinking effort: ',
    ' — tıklayarak değiştir (test-time compute)': ' — click to change (test-time compute)',
    'Onay modu: ': 'Approval mode: ',
    ' — tıklayarak değiştir': ' — click to change',
    'Yeni sohbetler için onay modu: ': 'Approval mode for new chats: ',
    'Varsayılan onay modu: ': 'Default approval mode: ',
    'İzin gerekiyor: ': 'Permission required: ',
    'Öz-denetim ': 'Self-check ',
    'öz-denetim açık': 'self-check on',
    ' araç': ' tool',
    'goose ile çalışmaya başla': 'Start working with goose',
    'Sohbette ': 'In the chat ',

    /* --- hazır promptlar --- */
    'Bu depoyu incele ve kısa bir özet çıkar': 'Inspect this repository and produce a short summary',
    'Projeyi derle ve hataları düzelt': 'Build the project and fix the errors',
    'Son değişiklikleri gözden geçir': 'Review the latest changes',

    /* --- statik ipuçları --- */
    'Elle:': 'Manual:',
    'İzleme:': 'Monitoring:',
    'Otomatik:': 'Automatic:',
    'yazı alanının altındaki “bağlamı özetle” düğmesi veya ': 'the “compact context” button under the input or the ',
    ' komutu.': ' command.',
    ' sağ alttaki sayaç bağlam kullanımını gösterir; % eşiği geçince tur otomatik özetlenir.':
      ' the counter at the bottom right shows context usage; past the % threshold the turn is compacted automatically.',
    ' eşik aşıldığında goose konuşmayı özetler ve aynı tur içinde devam eder (parametre: ':
      ' when the threshold is exceeded goose summarises the conversation and continues within the same turn (setting: ',
    ').': ').',

    /* --- dil değiştirici --- */
    'Dil': 'Language',
    'Dil değişikliği anında uygulanır ve bu tarayıcıda saklanır.':
      'The change applies instantly and is stored in this browser.',
    'Arayüz dili': 'Interface language',

    /* --- ikinci tur tamamlamalar --- */
    'Yerel modelinle konuş, dosyaları düzenle, komut çalıştır. Sağlayıcı ve model seçimi Ayarlar bölümünde.':
      'Talk to your local model, edit files, run commands. Provider and model are configured in Settings.',
    'Sağlayıcı': 'Provider',
    '— sağlayıcı seçin —': '— select a provider —',
    'listeden seç…': 'select from list…',
    'model kimliği': 'model id',
    'Açıkken her mesaja “yanıtı vermeden önce çözümünü doğrula” talimatı eklenir (self-verification). Küçük modellerde doğruluk artırır, tur süresini uzatır. Düşünme yoğunluğu yüksek + öz-denetim, zor görevlerde en iyi sonucu verir.':
      'When on, every message gets a “verify your solution before answering” instruction (self-verification). It improves accuracy on small models and lengthens the turn. High thinking effort plus self-check gives the best results on hard tasks.',
    'Eşik aşıldığında goose konuşmayı otomatik özetler, özeti bağlama koyar ve çalışmaya kaldığı yerden devam eder; tur kesilmez. "Kapalı" seçilirse yalnızca elle özetlenir.':
      'When the threshold is exceeded goose summarises the conversation, puts the summary into the context and keeps working from where it left off; the turn is not interrupted. With "Off" it only compacts manually.',
    'eşik aşıldığında goose konuşmayı özetler ve aynı tur içinde devam eder (parametre:':
      'when the threshold is exceeded goose summarises the conversation and continues within the same turn (setting:',
    'yazı alanının altındaki “bağlamı özetle” düğmesi veya':
      'the “compact context” button below the input, or',
    'sağ alttaki sayaç bağlam kullanımını gösterir; % eşiği geçince tur otomatik özetlenir.':
      'the counter at the bottom right shows context usage; past the % threshold the turn is compacted automatically.',
    'Dosya okuma/yazma ve dizin gezinme araçları (MCP referans sunucusu).':
      'File read/write and directory navigation tools (MCP reference server).',
    'Kalıcı bilgi grafiği: varlıklar, ilişkiler ve gözlemler.':
      'Persistent knowledge graph: entities, relations and observations.',
    'Yerel depo durumu, diff, log ve commit araçları.': 'Local repo status, diff, log and commit tools.',
    'Web sayfalarını getirip markdown’a çeviren araç.': 'Fetches web pages and converts them to markdown.',
    'SQLite veritabanında sorgu ve şema inceleme.': 'Query and inspect schemas in a SQLite database.',
    'Adım adım düşünme kaydı tutan planlama sunucusu (test-time reasoning desteği).':
      'Planning server that keeps a step-by-step thinking record (test-time reasoning support).',
    'Saat dilimi dönüşümleri ve güncel zaman araçları.': 'Time zone conversions and current time tools.',
    'Depo, issue ve PR araçları (GITHUB_PERSONAL_ACCESS_TOKEN gerekir).':
      'Repo, issue and PR tools (requires GITHUB_PERSONAL_ACCESS_TOKEN).',
    'goose @mention ile çağrılabilen alt ajanları .goose/agents, .claude/agents ve .agents/agents klasörlerinden yükler. Summon uzantısı açıkken ajanlar bağımsız bağlamda görev devralabilir.':
      'Loads sub-agents callable by @mention from .goose/agents, .claude/agents and .agents/agents. With the Summon extension on, agents can take over tasks in an independent context.',
    'Nasıl çalışır?': 'How does it work?',
    '@ajan-adı': '@agent-name',
    'yazınca öneri listesi çıkar; seçtiğinizde görev o ajana devredilir.':
      'shows a suggestion list; picking one hands the task to that agent.',
    'Hafızaya işle:': 'Consolidate into memory:',
    'bu sohbetin dökümü ayrı bir goose oturumunda analiz edilir; tekrar kullanılabilir kararlar, komutlar, tuzaklar ve tercihler MEMORY.md’ye':
      'this chat’s transcript is analysed in a separate goose session; reusable decisions, commands, pitfalls and preferences are',
    'birleştirilerek': 'merged and',
    'yazılır (en fazla 80 satır, tekrarlar temizlenir).': 'written into MEMORY.md (at most 80 lines, duplicates removed).',
    'geçmiş sohbetlerde arama ve oturum özeti yüklemeyi sağlar; açıksa goose “hatırla” tipi isteklerde eski konuşmaları tarar.':
      'enables searching past chats and loading session summaries; when on, goose scans older conversations for recall-style requests.',
    'Bağlam özetleme:': 'Context compaction:',
    'Model ve bağlam sekmesindeki eşik ile uzun turlarda bağlam sıkıştırılır; MEMORY.md bundan bağımsız kalıcıdır.':
      'with the threshold on the Model & context tab, long turns get compacted; MEMORY.md stays durable regardless.',
    'goose web UI · ACP (Agent Client Protocol) üzerinden çalışır. Sohbetler goose’un kendi oturum deposunda saklanır; bu arayüz yalnızca bir istemcidir. Tasarım dili design-md-mcp koleksiyonundaki Linear sisteminden uyarlanmıştır.':
      'goose web UI · runs over ACP (Agent Client Protocol). Chats live in goose’s own session store; this UI is only a client. The design language is adapted from the Linear system in the design-md-mcp collection.',
    'ayarları kapat': 'close settings',
    'Modelleri yenile': 'Refresh models',
    '＋ model ekle': '+ add model',
    'model ekle': 'add model',
    'yok': 'none',
    'MEMORY.md kaydet': 'Save MEMORY.md',
    'yeni sohbet': 'new chat',
    '/ komutu': '/ command',
    'Komutlar': 'Commands',
    'Ayarları kapat': 'Close settings',
    'Ajanlar (multi-agent)': 'Agents (multi-agent)',
    'Sohbette': 'Type',
    'Sohbeti sil': 'Delete chat',
    'model ara…': 'search models…',
    'model ara...': 'search models...',
    'listeden seç': 'select from the list',
    'düşünüyor': 'thinking',
    'düşünme': 'thinking',
    'yanıt': 'response',
    'Yanıt': 'Response',
    'Araç çağrısı': 'Tool call',
    'Araç sonucu': 'Tool result',
    'Plan': 'Plan',
    'İzin verildi': 'Allowed',
    'Reddedildi': 'Denied',
    'Bekliyor': 'Waiting',
    'Ajan dosyası YAML ön bilgisi (': 'An agent file is YAML front matter (',
    'Yerel:': 'Local:',
    'Ajanlar bağımsız bağlamda çalışır (summon/delegate); büyük işleri paralel parçalara bölmek için idealdir.':
      'Agents run in an independent context (summon/delegate), ideal for splitting large jobs in parallel.',
    'Yeni ajan': 'New agent',
    'Ad': 'Name',
    'Talimatlar': 'Instructions',
    'Özetle': 'Compact',
    'Bağlamı özetle': 'Compact context',
    'Yeni sohbetler bu dizinde başlar.': 'New chats start in this folder.',
  };

  const RULES = [
    [/^(\d+) dosya seçildi\.$/, '$1 file(s) selected.'],
    [/^(\d+) gün$/, '$1 days'],
    [/^(.+) · (klasör|dosya)$/, '$1 · $2'],
    [/^(klasör|dosya) · (.+)$/, '$1 · $2'],
    [/^(.+): (etkin|devre dışı)$/, '$1: $2'],
    [/^İzin gerekiyor: (.+)$/, 'Permission required: $1'],
    [/^Model: (.+)$/, 'Model: $1'],
    [/^Onay modu: (.+) — tıklayarak değiştir$/, 'Approval mode: $1 — click to change'],
    [/^Düşünme yoğunluğu: (.+) — tıklayarak değiştir \(test-time compute\)$/,
      'Thinking effort: $1 — click to change (test-time compute)'],
    [/^Düşünme yoğunluğu: (.+)$/, 'Thinking effort: $1'],
    [/^düşünme: (.+)$/, 'thinking: $1'],
    [/^Yeni sohbetler için onay modu: (.+)$/, 'Approval mode for new chats: $1'],
    [/^Varsayılan onay modu: (.+)$/, 'Default approval mode: $1'],
    [/^Öz-denetim (açık|kapalı)$/, 'Self-check $1'],
    [/^Chat Recall (açık|kapalı)$/, 'Chat Recall $1'],
    [/^Bağlam %(\d+) dolu — eşik aşıldı, goose otomatik özetleyecek\.$/,
      'Context $1% full — threshold exceeded, goose will compact automatically.'],
    [/^(.+) uzantısı kaldırılsın mı\?$/, 'Remove the $1 extension?'],
    [/^(.+) varsayılan içeriğe dönsün mü\?$/, 'Revert $1 to its default content?'],
    [/^Ajan oluşturuldu: (.+)$/, 'Agent created: $1'],
    [/^Sağlayıcı oluşturuldu: (.+)$/, 'Provider created: $1'],
    [/^(.+) eklendi \((.+)\)\.$/, '$1 added ($2).'],
    [/^goose serve yeniden başladı \(port (.+)\)\.$/, 'goose serve restarted (port $1).'],
    [/^(.+):? (\d+) araç$/, '$1: $2 tools'],
    [/^(.+) \(yapılandırılmadı\)$/, '$1 (not configured)'],
    [/^(.+) \(hazır değil\)$/, '$1 (not ready)'],
  ];

  /* sözcük düzeyinde yedek sözlük (tam eşleşme bulunamazsa) */
  const PHRASES = [
    ['varsayılan model', 'default model'],
    ['yapılandırılmadı', 'not configured'],
    ['hazır değil', 'not ready'],
    ['devre dışı', 'disabled'],
    ['etkin', 'enabled'],
    ['araç', 'tool'],
    ['araçlar', 'tools'],
    ['klasör', 'folder'],
    ['dosya', 'file'],
    ['sağlayıcı', 'provider'],
    ['bağlam', 'context'],
    ['sohbet', 'chat'],
    ['oturum', 'session'],
    ['izin', 'permission'],
    ['uzantı', 'extension'],
    ['ajan', 'agent'],
    ['hafıza', 'memory'],
    ['model', 'model'],
    ['yükleniyor', 'loading'],
    ['kaydedildi', 'saved'],
    ['açık', 'on'],
    ['kapalı', 'off'],
    ['dolu', 'full'],
    ['şimdi', 'now'],
  ].sort((a, b) => b[0].length - a[0].length);

  const IGNORE = new Set(['Türkçe', 'English', 'Türkçe / English', 'goose']);
  const TURKISH = /[çğıöşüÇĞİÖŞÜ]/;
  const textOriginals = new WeakMap();
  const attrOriginals = new WeakMap();
  const observedAttrs = ['placeholder', 'title', 'aria-label'];
  let lang = 'tr';
  let quiet = false;

  function reportUntranslated(text) {
    if (quiet) return;
    if (/^[\s\d.,%·\-—•/()]+$/.test(text)) return;
    if (!TURKISH.test(text)) return;
    console.info('[i18n] çevrilmemiş:', JSON.stringify(text));
  }

  function translateOne(src) {
    if (lang !== 'en' || !src) return src;
    const trimmed = src.trim();
    if (!trimmed) return src;
    if (IGNORE.has(trimmed)) return src;
    if (trimmed.startsWith('• ') || trimmed.startsWith('· ')) {
      const mark = trimmed.slice(0, 2);
      const rest = trimmed.slice(2).trim();
      const body = EN[rest] || (substitutePhrases(rest) !== rest ? substitutePhrases(rest) : null);
      if (body) return src.replace(trimmed, mark + body);
    }
    if (Object.prototype.hasOwnProperty.call(EN, trimmed)) {
      return src.replace(trimmed, EN[trimmed]);
    }
    for (const [re, rep] of RULES) {
      if (re.test(trimmed)) {
        const out = trimmed.replace(re, rep);
        if (TURKISH.test(out)) {
          /* kural içindeki Türkçe parçaları da çevir */
          return src.replace(trimmed, substitutePhrases(out));
        }
        return src.replace(trimmed, out);
      }
    }
    if (TURKISH.test(trimmed)) {
      reportUntranslated(trimmed);
      if (trimmed.length > 32) return src;
      const partial = substitutePhrases(trimmed);
      if (partial !== trimmed) return src.replace(trimmed, partial);
    }
    return src;
  }

  function substitutePhrases(text) {
    let out = text;
    for (const [tr, en] of PHRASES) {
      if (out.indexOf(tr) !== -1) out = out.split(tr).join(en);
    }
    if (Object.prototype.hasOwnProperty.call(EN, out)) out = EN[out];
    return out;
  }

  function translateTextNode(node) {
    const parent = node.parentElement;
    if (!parent) return;
    const tag = parent.tagName;
    if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'TEXTAREA') return;
    const stored = textOriginals.get(node);
    const source = stored === undefined ? node.nodeValue : stored;
    if (stored === undefined) {
      if (lang !== 'en') return;
      const out = translateOne(source);
      if (out !== source) {
        textOriginals.set(node, source);
        node.nodeValue = out;
      }
      return;
    }
    const out = lang === 'en' ? translateOne(source) : source;
    if (node.nodeValue !== out) node.nodeValue = out;
  }

  function translateAttr(el) {
    if (!el.getAttribute) return;
    let store = attrOriginals.get(el);
    for (const name of observedAttrs) {
      const current = el.getAttribute(name);
      if (current == null) continue;
      const original = store && store[name] !== undefined ? store[name] : current;
      if (!store || store[name] === undefined) {
        if (lang !== 'en') continue;
        const out = translateOne(original);
        if (out !== original) {
          store = store || {};
          store[name] = original;
          attrOriginals.set(el, store);
          el.setAttribute(name, out);
        }
        continue;
      }
      const out = lang === 'en' ? translateOne(original) : original;
      if (current !== out) el.setAttribute(name, out);
    }
  }

  function walk(root) {
    if (!root) return;
    if (root.nodeType === Node.TEXT_NODE) {
      translateTextNode(root);
      return;
    }
    if (root.nodeType !== Node.ELEMENT_NODE && root.nodeType !== Node.DOCUMENT_NODE) return;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) translateTextNode(node);
    if (root.nodeType === Node.ELEMENT_NODE) translateAttr(root);
    const els = root.querySelectorAll ? root.querySelectorAll('[placeholder],[title],[aria-label]') : [];
    for (const el of els) translateAttr(el);
  }

  function apply(root) {
    walk(root || document.body);
  }

  function updateControls() {
    document.documentElement.lang = lang;
    document.querySelectorAll('[data-lang-value]').forEach((el) => {
      el.textContent = lang.toUpperCase();
    });
    document.querySelectorAll('[data-lang-select]').forEach((el) => {
      if (el.value !== lang) el.value = lang;
    });
    document.querySelectorAll('[data-lang-option]').forEach((el) => {
      el.classList.toggle('active', el.dataset.langOption === lang);
    });
  }

  async function setLang(next, opts) {
    const value = next === 'en' ? 'en' : 'tr';
    const changed = value !== lang;
    lang = value;
    try {
      localStorage.setItem(STORAGE_KEY, lang);
    } catch {
      /* ignore */
    }
    updateControls();
    apply(document.body);
    if (changed && !(opts && opts.persist === false)) {
      try {
        await fetch('/api/settings', {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ uiLang: lang }),
        });
      } catch {
        /* sunucu kapalıysa yalnız tarayıcıda kalır */
      }
    }
    document.dispatchEvent(new CustomEvent('goose:lang', { detail: { lang } }));
  }

  function toggle() {
    setLang(lang === 'en' ? 'tr' : 'en');
  }

  function boot() {
    let initial = 'tr';
    try {
      initial = localStorage.getItem(STORAGE_KEY) || 'tr';
    } catch {
      /* ignore */
    }
    lang = initial === 'en' ? 'en' : 'tr';
    updateControls();
    apply(document.body);
    const chip = document.getElementById('chip-lang');
    if (chip) {
      chip.addEventListener('click', toggle);
      chip.title = 'Dil / Language';
    }
    document.querySelectorAll('[data-lang-option]').forEach((el) => {
      el.addEventListener('click', () => setLang(el.dataset.langOption));
    });
    const observer = new MutationObserver((records) => {
      for (const rec of records) {
        if (rec.type === 'characterData') {
          translateTextNode(rec.target);
          continue;
        }
        for (const node of rec.addedNodes) walk(node);
      }
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    document.addEventListener('goose:lang', () => {});
  }

  window.GooseI18n = {
    t: translateOne,
    apply,
    setLang,
    toggle,
    getLang: () => lang,
    languages: ['tr', 'en'],
    /* sunucudan gelen tercih (ör. başka cihazda seçilmiş) */
    syncFromServer(value, opts) {
      if (!value || (value !== 'tr' && value !== 'en')) return;
      if (value === lang) return;
      const stored = (() => {
        try {
          return localStorage.getItem(STORAGE_KEY);
        } catch {
          return null;
        }
      })();
      if (stored && !(opts && opts.force)) return;
      setLang(value, { persist: false });
    },
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
