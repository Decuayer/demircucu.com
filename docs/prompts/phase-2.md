# demircucu.com — Faz 2 Geliştirme Görevi: Kimlik, Topluluk Blogu, Admin Yönetimi, Bildirim ve Audit Log

Sen bu repoda (Decuayer/demircucu.com) çalışan kıdemli bir full-stack mühendissin. Aşağıdaki görevleri, "Çalışma Disiplini" bölümündeki kurallara harfiyen uyarak, fazlar halinde ve her fazın başında benden plan onayı alarak uygula.

---

## 0. Çalışma Disiplini (bunu ihlal etme)

1. KOD YAZMADAN ÖNCE KEŞİF. İlk iş olarak şunları oku ve anla; bu aşamada tek satır kod yazma, tek dosya değiştirme:
   - package.json (script'ler, bağımlılıklar, paket yöneticisi — lock dosyasından tespit et), tsconfig.json, eslint ve prettier yapılandırması, next.config.ts, proxy.ts / middleware.ts
   - prisma/schema.prisma, prisma.config.ts, prisma/migrations, seed dosyası
   - Klasör yapısı: app/[locale]/**, app/actions/**, app/api/**, lib/**, components/**, messages/tr.json, messages/en.json
   - AGENTS.md, CLAUDE.md, README ve docs/ altındaki mevcut raporlar (daha önce kapsamlı bir iyileştirme çalışması yapıldı; hangi kısımlarının uygulandığını tespit et: proxy.ts, requireAdmin/guard'lar, rate limiting altyapısı, sanitizer, upload pipeline, MediaFile alanları, auth callback, testler, CI)
   - Mevcut auth akışı (Supabase Auth + @supabase/ssr), Resend entegrasyonu, TipTap editör kurulumu, medya kütüphanesi, yorum ve iletişim mesajı admin sayfaları
   - Next.js 16 kullanılıyor: ilgili konularda kod yazmadan önce node_modules/next/dist/docs/ altındaki dokümanı oku (proxy.ts, server actions güvenliği, after(), caching/cacheTag/updateTag, route handlers, next/image). Prisma 7 ve Supabase SSR için güncel kalıplara uy.
2. KEŞİF RAPORU + PLAN ONAYI. Keşif sonunda bana şunları sun ve onayımı bekle:
   - Mevcut mimarinin kısa özeti ve bu görevlerle çakışan/etkileşen yerler
   - Önerdiğin veri modeli değişikliklerinin tamamı (Prisma şema diff'i olarak)
   - Faz faz yol haritası (Bölüm 3), her faz için dokunulacak dosyalar, yeni bağımlılık önerileri (gerekçesiyle) ve riskler
   - Bölüm 5'teki karar noktaları için önerilerin
     Onay gelmeden uygulamaya geçme. Her yeni faza başlamadan önce o fazın ayrıntılı planını kısaca tekrar onaylat.
3. KOD KALİTESİ
   - TypeScript strict. any yasak; as unknown as, @ts-ignore, @ts-expect-error, gerekçesiz eslint-disable yasak. Harici veri (form, request body, query param, DB JSON alanları, 3. parti API yanıtları) her zaman zod ile parse edilir; tipler zod şemalarından türetilir.
   - Clean Architecture ve SOLID: UI → server action / route handler (ince katman: auth + validation + çağrı) → domain servisleri (lib/<modül>/*, import "server-only") → veri erişimi (Prisma). İş kuralı component'lerde veya action dosyalarında dağınık durmaz. Kanal sağlayıcıları, depolama, kota gibi değişebilir parçalar arayüz (interface) arkasında.
   - OWASP: her mutation'da sunucu tarafında kimlik + yetki + girdi doğrulaması; IDOR kontrolü (kullanıcı yalnızca kendi kaynağını değiştirebilir); hata mesajlarında iç detay sızdırma yok; tüm HTML sunucuda sanitize edilir; open redirect yok (next/redirect parametreleri yalnızca göreli ve allowlist'li yollar); secret'lar yalnızca sunucuda.
   - Core Web Vitals: public sayfalar statik/ISR kalmalı; yeni özellikler (bildirim zili, editör, tur/onboarding) public sayfaları dinamik yapmamalı. Ağır client kod (editör, diff görüntüleyici, grafikler) dynamic import ile yalnızca ihtiyaç duyulan rotada yüklenir. Görseller next/image ile, width/height ve sizes ile.
   - Gereksiz kütüphane kurma. Önce mevcut bağımlılıklarla (shadcn/ui, TipTap, sharp, zod, mevcut rate limiter, Resend) çöz. Yeni bir paket gerekiyorsa adını, boyutunu, alternatifini ve gerekçesini planda belirt ve onay al.
   - Yarım iş yok: TODO, FIXME, "implement later", boş fonksiyon gövdesi, mock veri, sahte buton bırakma. Bir şey bu fazda yapılmayacaksa koda koyma; açık konular listesine yaz.
   - Mevcut çalışan yapıyı bozma. Mevcut admin blog akışı, bilingual (TR/EN) admin yazıları, yorum/beğeni, GitHub senkronizasyonu, analitik ve tag sistemi (varsa) çalışmaya devam etmeli. Var olan verileri koruyan migration'lar yaz.
   - i18n: UI'da görünen her metin messages/tr.json ve messages/en.json içinde; iki dosyanın anahtar kümesi birebir aynı olmalı. Hardcoded metin yok. Tarih/sayı biçimlendirme mevcut locale yardımcıları ile.
   - Erişilebilirlik: WCAG 2.2 AA; her input'un görünür label'ı var (placeholder label yerine geçmez), klavye ile kullanılabilirlik, focus yönetimi, aria nitelikleri, prefers-reduced-motion.
   - Kod, yorumlar, commit mesajları, PR açıklamaları ve docs/ altındaki dokümanlar İngilizce.
4. GIT VE VERİTABANI
   - Her faz için ayrı branch (feat/..., fix/..., chore/...), Conventional Commits, küçük ve anlamlı commit'ler. Force push, history rewrite, git reset --hard yok.
   - Şema değişiklikleri yalnızca prisma migrate ile, isimli migration dosyaları olarak (db push yok). Production veritabanına dokunan hiçbir komutu (migrate deploy, veri taşıma script'i, SQL) bana sormadan çalıştırma; önce SQL'i ve geri alma planını göster. Veri taşıma script'leri idempotent ve --dry-run destekli.
   - .env dosyalarını commit etme; her yeni değişkeni açıklamasıyla .env.example'a ekle.
5. HER FAZIN SONUNDA KALİTE KAPISI
   - Sırasıyla çalıştır: lint, type-check (script yoksa tsc --noEmit), ilgili testler, build. Hepsi temiz geçmeden bir sonraki faza geçme. Bir kontrol başarısızsa sorunu düzelt; kuralı gevşeterek veya testi atlayarak geçme.
   - Faz özeti ver: ne yapıldı, hangi dosyalar, eklenen migration'lar, test sonuçları, UI değişikliklerinde ekran görüntüsü (Playwright varsa), benim yapmam gereken manuel adımlar, açık sorular.

---

## 1. Ürün Kararları (sabit, sorgulama)

- Sosyal giriş: Google ve LinkedIn (Supabase "linkedin_oidc" sağlayıcısı) aktif. Apple girişi kodu eksiksiz hazırlanır ama bir özellik bayrağıyla kapalıdır (sunucu tarafında okunan AUTH_APPLE_ENABLED ve ilgili env'ler yoksa buton render edilmez ve sağlayıcı reddedilir). Apple Developer hesabı yok.
- Topluluk blog yazıları ayrı bir bölümde değil, aynı /blog listesinde görünür. Her yazıda yazar bilgisi (avatar + görünen ad) bulunur ve listede "Tümü / Demir'in yazıları / Topluluk" filtresi ile yazar filtresi (?author=username) vardır.
- Kullanıcı yazıları tek dillidir (TR veya EN; yazar seçer). Admin yazıları mevcut bilingual yapıyı korur.
- Kullanıcının URL ile eklediği görseller sunucuda indirilip doğrulanır, optimize edilir ve kendi storage'ımıza taşınır; harici URL asla doğrudan render edilmez.
- Bildirim kanalları: panel içi (in-app) ve e-posta (mevcut Resend entegrasyonu üzerinden) aktif. SMS ve WhatsApp için sağlayıcı arayüzü, sağlayıcı kayıt defteri (registry), veritabanı ayar yapısı ve admin ayar ekranı eksiksiz kurulur. İleride admin panelinden API bilgileri girilip "Test gönder" başarılı olduktan sonra tek anahtarla aktif edilebilir olmalıdır. Varsayılan durum: kapalı, "yapılandırılmamış".

---

## 2. Görevler ve Kabul Kriterleri

### G1 — Sosyal Giriş (Google, LinkedIn, Apple [bayraklı]) ve Onboarding

- Kayıt ve giriş aynı OAuth akışını kullanır (signInWithOAuth → /[locale]/auth/callback → exchangeCodeForSession). Callback'te: yeni kullanıcıysa profil idempotent şekilde oluşturulur (mevcut profil oluşturma mekanizmasını tespit et ve onu kullan; yoksa DB trigger veya idempotent upsert öner); next parametresi yalnızca göreli, allowlist'li yollara izin verir.
- Hesap bağlama: aynı doğrulanmış e-posta ile gelen sosyal giriş Supabase'in otomatik kimlik bağlama davranışına göre mevcut hesaba bağlanır; bu davranışı doğrula ve beklenmeyen durumları (doğrulanmamış e-posta ile aynı adrese sahip hesap) güvenli şekilde ele al. Profil sayfasında "Bağlı hesaplar" bölümünden sağlayıcı bağlama/ayırma (linkIdentity/unlinkIdentity); son giriş yöntemi ayrılamaz.
- Eksik bilgi tamamlama (onboarding): Sosyal girişle gelen kullanıcıda zorunlu alanlar (kullanıcı adı, görünen ad tercihi, ad soyad sağlayıcıdan gelmediyse) eksikse /[locale]/onboarding sayfasına yönlendirilir. Profile.onboardingCompletedAt alanı tutulur. Onboarding tamamlanmadan korumalı aksiyonlar (yorum, beğeni, blog yazma) sunucu tarafında reddedilir; proxy seviyesinde yönlendirme yalnızca UX içindir, asıl kontrol guard'larda. Auth, onboarding, çıkış ve statik dosyalar yönlendirme döngüsüne girmez. Sağlayıcıdan gelen ad ve avatar ön doldurulur.
- Apple: ad bilgisi yalnızca ilk girişte gelir ve e-posta gizli relay adresi olabilir; ilk girişte gelen adı kaydet, relay adresi geçerli kabul et.
- E-posta/şifre ile kayıt mevcut haliyle korunur ve aynı onboarding kurallarına tabidir.
- Supabase panelinde benim yapmam gereken ayarları (Google ve LinkedIn OIDC sağlayıcı kurulumu, redirect URL allowlist, Apple için gerekenler) adım adım docs/auth-setup.md olarak yaz.
- Kabul: Google ve LinkedIn ile hem ilk kayıt hem tekrar giriş çalışır; eksik alanlı kullanıcı onboarding'e düşer ve tamamlamadan korumalı aksiyon yapamaz; Apple butonu bayrak kapalıyken DOM'da yoktur ve sağlayıcı sunucuda reddedilir.

### G2 — Kullanıcı Adı ve Görünen Ad Tercihi

- Profile: username (benzersiz, büyük/küçük harf duyarsız benzersizlik — normalize edilmiş sütun veya citext + unique index), displayNamePreference enum (FULL_NAME | USERNAME), usernameChangedAt.
- Kurallar (zod + DB kısıtları birlikte): 3–30 karakter, ^[a-z0-9](?:[a-z0-9._]*[a-z0-9])?$, ardışık nokta/alt çizgi yok; rezerve kelime listesi (admin, api, auth, root, support, system, null, undefined, demir, demircucu, moderator, blog, settings vb. — tek bir sabit dosyada); değiştirme bekleme süresi (varsayılan 30 gün, admin bunu aşabilir).
- Canlı müsaitlik kontrolü: debounce'lu, rate limit'li, yanıtı hesap varlığı dışında bilgi sızdırmayan bir endpoint.
- Tek bir getPublicDisplayName(profile) yardımcı fonksiyonu; site genelinde ad gösterilen her yer (yorumlar, blog yazarı, header menüsü, admin listeleri) bunu kullanır. Grep ile tüm kullanım yerlerini bul ve dönüştür.
- Mevcut kullanıcılar için migration: çakışmasız otomatik username üretimi (e-posta yerel kısmından + çakışmada sayı eki), dry-run çıktısını bana göster.
- Kabul: aynı kullanıcı adının farklı harf büyüklüğüyle iki kez alınamadığı, rezerve kelimelerin reddedildiği, tercih değişiminin tüm yüzeylere yansıdığı testlerle kanıtlı.

### G3 — Topluluk Blogu (Kullanıcı Yazıları, Onay Akışı, Kota, Medya İzolasyonu)

Veri modeli (öneri; son halini planda sun):

- BlogPost'a: authorId (Profile), authorType (OWNER | COMMUNITY) veya yazarın rolünden türetme (gerekçeli seç), language (TR | EN; admin bilingual yazılar için uygun temsil), status enum (DRAFT | PENDING_REVIEW | CHANGES_REQUESTED | PUBLISHED | REJECTED | ARCHIVED), submittedAt, reviewedAt, reviewedById, reviewNote, publishedAt.
- BlogPostRevision: yayındaki bir yazının düzenlenmesi yeni bir revizyon oluşturur (PENDING_REVIEW); onaylanana kadar canlı sürüm değişmez. Onay atomik transaction ile canlıya alınır.
- İçerik: TipTap JSON (kaynak) + sunucuda üretilmiş ve sanitize edilmiş HTML. İstemciden gelen HTML'e asla güvenilmez.

Yetki ve akış:

- Blog yazabilmek için: giriş yapmış, e-postası doğrulanmış, onboarding'i tamamlanmış, banlı olmayan kullanıcı.
- Kullanıcı yalnızca kendi yazılarını görür/düzenler/silebilir (DRAFT, CHANGES_REQUESTED, REJECTED durumunda düzenleme; PUBLISHED için revizyon). Her işlemde sahiplik kontrolü (IDOR testi zorunlu).
- Admin/moderatör: inceleme kuyruğu (filtre, sıralama), revizyon ile canlı sürüm arasında fark (diff) görünümü, onayla / değişiklik iste (not ile) / reddet (gerekçe ile) / yayından kaldır / sil. Admin her yazıyı tam yetkili editörle düzenleyebilir (slug, SEO alanları, kapak, etiketler, öne çıkarma yalnızca admin). Durum değişikliklerinde yazara e-posta (Resend) ve "Yazılarım" sayfasında durum + admin notu.
- Kullanıcılar yalnızca mevcut etiketlerden seçebilir, yeni etiket oluşturamaz.

Kötüye kullanım koruması (tüm limitler admin ayarlarından değiştirilebilir, aşağıdakiler varsayılan):

- Günlük yeni yazı gönderimi: 3; aynı anda bekleyen (PENDING_REVIEW) yazı/revizyon: 5; günlük revizyon gönderimi: 10.
- Başlık ≤ 120 karakter, özet ≤ 300, içerik ≤ 60.000 karakter (düz metin), yazı başına ≤ 15 görsel.
- Görsel: dosya başına ≤ 5 MB, kullanıcı başına günlük ≤ 30 görsel ve ≤ 50 MB, toplam kullanıcı depolama kotası (varsayılan 200 MB).
- Otomatik kaydetme: en sık 10 saniyede bir, ayrıca rate limit.
- Kota kontrolleri eşzamanlı isteklerde aşılamamalı (race condition): sayım + yazma aynı transaction içinde, uygun kilitleme (ör. kullanıcı bazlı advisory lock veya sayaç satırı) ile. Paralel istek testi yaz.
- Mevcut rate limiting altyapısını kullan; yoksa planda öner.

Görsel pipeline (yükleme ve URL ile ekleme ortak servis):

- Sunucu tarafı doğrulama: magic-byte kontrolü, allowlist (jpeg, png, webp, gif, avif; kullanıcılar için SVG yasak), sharp ile limitInputPixels (ör. 40 MP) — decompression bomb koruması, EXIF/metadata temizleme, yeniden kodlama (WebP, maks. 2000 px genişlik), width/height/blurDataURL üretimi, içerik hash'li dosya adı.
- URL ile ekleme (SSRF koruması zorunlu): yalnızca https; DNS çözümlemesi sonrası özel/loopback/link-local/CGNAT/multicast/metadata (169.254.169.254) IPv4 ve IPv6 aralıklarının reddi; her yönlendirmede (en fazla 3) yeniden doğrulama; bağlantı ve toplam zaman aşımı; stream sırasında bayt limiti aşılınca iptal; cookie/kimlik bilgisi gönderilmez; content-type + magic-byte kontrolü. İndirilen görsel aynı kotaya sayılır. SSRF guard için kapsamlı birim testleri (özel IP'ye çözülen alan adı, IP literal'leri, IPv6 eşlemeleri, yönlendirme zinciri).
- Medya izolasyonu: MediaFile'a ownerId ve scope (ADMIN | USER) eklenir; kullanıcı dosyaları ayrı bir path önekinde (ör. user-content/{userId}/). Kullanıcının medya seçicisi yalnızca kendi dosyalarını listeler; admin medya kütüphanesine ve diğer kullanıcıların dosyalarına hiçbir endpoint üzerinden erişemez (listeleme, arama, ID ile getirme — hepsi sahiplik filtreli; test ile kanıtla). Admin kütüphanesi tüm dosyaları sahip filtresiyle gösterir.
- Kullanılmayan kullanıcı görselleri için temizleme aracı (X günden eski, hiçbir yazıda geçmeyen); otomatik silme değil, admin onaylı.

Editör ve UX:

- Kullanıcı editörü TipTap'in kısıtlı bir uzantı setini kullanır (başlıklar, paragraf, listeler, alıntı, kod bloğu, link, görsel, tablo isteğe bağlı; ham HTML, iframe, embed yok). Linklere rel="nofollow ugc noopener" ve target kontrolü sunucuda eklenir.
- Editör sayfası: başlık, dil seçimi, kapak görseli, özet, etiketler, içerik, canlı önizleme, kelime sayısı/okuma süresi, otomatik kaydetme durumu göstergesi, kaydedilmemiş değişiklik uyarısı, gönderim öncesi kontrol listesi (zorunlu alanlar, görsel alt metinleri).
- İlk kullanım rehberi: editörün ana öğelerini adım adım tanıtan, mevcut Popover/Tooltip primitifleriyle yapılmış bir tur (yeni kütüphane kurmadan; gerekiyorsa gerekçeyle öner). Klavye ile gezilebilir, atlanabilir, tamamlandığında Profile'da işaretlenir, "Yardım" butonuyla tekrar açılabilir. Ayrıca kalıcı kısa bir "Yazım rehberi / kurallar" paneli.
- Kullanıcı için "Yazılarım" sayfası: durum filtreli liste, admin notları, kota kullanımı göstergesi.
- Public /blog: yazar bilgisi, dil rozeti, içerikte doğru lang niteliği, "Tümü / Demir'in yazıları / Topluluk" filtresi, ?author= filtresi; yalnızca PUBLISHED içerik; hreflang/canonical/JSON-LD (BlogPosting.author) doğru.
- Kabul: kullanıcı yazı oluşturur → onaya gönderir → admin onaylar → /blog'da görünür; yayındaki yazı düzenlenince canlı sürüm onaya kadar değişmez; kota aşımı ve IDOR girişimleri reddedilir; kullanıcı admin medyasını hiçbir yoldan göremez.

### G4 — Admin Kullanıcı Yönetimi

- /admin/users: sunucu tarafı arama (ad, kullanıcı adı, e-posta), filtre (rol, durum: aktif/banlı/doğrulanmamış/onboarding eksik, sağlayıcı, kayıt tarihi aralığı), sıralama, sayfalama; durum URL query parametrelerinde.
- /admin/users/[id]: profil bilgileri, bağlı sağlayıcılar, kayıt/son giriş zamanları, yazıları, yorumları, kota kullanımı, audit log zaman çizelgesi (G7).
- Düzenleme: ad, kullanıcı adı (bekleme süresini aşabilir), bio, avatar kaldırma, görünen ad tercihi.
- Ban: süreli (bitiş tarihi) veya kalıcı, zorunlu gerekçe. Hem Supabase Auth seviyesinde (auth.admin.updateUserById ile ban_duration) hem uygulama seviyesinde (Profile.bannedUntil, banReason) uygulanır; mevcut JWT'ler süresi dolana kadar geçerli kalacağı için tüm guard'lar her mutation'da ban durumunu kontrol eder. Ban kaldırma.
- Rol/yetki: rol enum'u (USER | MODERATOR | ADMIN) ve kodda tek bir izin haritası (lib/auth/permissions.ts: rol → izin listesi). Tüm guard'lar izin bazlı (requirePermission("blog.review") gibi). MODERATOR: blog inceleme ve yorum moderasyonu; kullanıcı yönetimi ve ayarlar yalnızca ADMIN.
- Koruma kuralları: son ADMIN düşürülemez/banlanamaz/silinemez; admin kendini banlayamaz; rol değişikliği ve ban onay diyaloğu ister.
- Hesap silme (admin veya kullanıcının kendisi): KVKK uyumlu anonimleştirme seçeneği (yazılar "Silinmiş kullanıcı" olarak kalır veya kaldırılır — seçenekli), Supabase kullanıcısının silinmesi, tutarlı transaction.
- Kabul: izin matrisi testi (anonim / USER / MODERATOR / ADMIN × her kullanıcı yönetimi aksiyonu); banlı kullanıcının hiçbir mutation'ı geçmez.

### G5 — Yorumlar ve Mesajlarda Arama/Filtreleme

- Admin yorumlar: metin araması (içerik, yazar), filtreler (durum: görünür/gizli, yazı, yazar, tarih aralığı), sıralama, sayfalama, toplu işlemler (gizle/göster/sil), yazıya ve kullanıcıya hızlı geçiş.
- Admin mesajlar: metin araması (ad, e-posta, konu, içerik), filtreler (okundu/okunmadı, arşiv, tarih aralığı), toplu işlemler (okundu işaretle, arşivle, sil).
- Arama sunucu tarafında, debounce'lu, URL ile paylaşılabilir; uygun indeksler (veri hacmi küçükse ILIKE + gerekiyorsa pg_trgm; seçimini gerekçelendir).
- Toplu işlemler audit log'a yazılır.

### G6 — Admin Bildirim Sistemi

Mimari (sektör standardı, bunu uygula):

- Olay kataloğu: tek dosyada tip güvenli olay tanımları (event key, varsayılan önem derecesi, varsayılan kanallar, şablon, deep link üretici). Başlangıç olayları: contact_message.received, comment.created, comment.reported (raporlama varsa), blog.submitted, blog.revision_submitted, blog.published, blog.edited_by_admin, user.registered, user.banned, user.role_changed, security.admin_login_failed_burst, quota.exceeded_repeatedly, github_sync.failed (mevcutsa), system.job_failed. Kod tabanında var olan ve bildirimi anlamlı olan başka olaylar bulursan öner.
- Outbox pattern: olay, tetikleyen mutation ile aynı transaction içinde NotificationEvent (outbox) tablosuna yazılır. Dispatcher bunu alıcı ve tercihlere göre Notification (in-app) ve NotificationDelivery (kanal bazlı teslim: PENDING | SENT | FAILED | SKIPPED, attempt sayısı, son hata, idempotency anahtarı) kayıtlarına dönüştürür.
- Dağıtım: after() ile yanıtı geciktirmeden anlık gönderim; başarısız teslimler için sınırlı ve üstel geri çekilmeli yeniden deneme. Hosting planını tespit et (Vercel Hobby günde tek cron'a izin verir): planına uygun bir cron süpürücü + admin panelinde manuel "yeniden dene" butonu. Cron endpoint'leri CRON_SECRET ile korunur.
- Gürültü kontrolü: aynı olay türü kısa sürede tekrarlanırsa gruplama ("5 yeni yorum"); e-posta için teslim modu: anlık / saatlik özet / günlük özet (cron kısıtına göre uygun olanları sun); sessiz saatler (SMS/WhatsApp için; kritik önem derecesi hariç).
- Tercihler: NotificationPreference — olay × kanal matrisi; bölüm bazlı ana anahtarlar (Mesajlar, Yorumlar, Blog, Kullanıcılar, Güvenlik, Sistem); kanal bazlı genel açma/kapama. Admin panelinde matris tablo arayüzü.
- Kanallar arayüz arkasında: NotificationChannel { id; isConfigured(); send(message, recipient): Promise<DeliveryResult> } ve bir sağlayıcı kayıt defteri.
  - InAppChannel ve EmailChannel (mevcut Resend entegrasyonunu yeniden kullan; şablonlar i18n'li, mevcut e-posta şablon yaklaşımıyla tutarlı).
  - SmsChannel ve WhatsAppChannel: sağlayıcıdan bağımsız arayüz, yapılandırma şeması (zod), admin ayar ekranı (sağlayıcı seçimi, kimlik bilgileri, gönderen numara, alıcı numara E.164 doğrulamalı, WhatsApp için onaylı şablon adı ve dil), "Test gönder" butonu ve test başarılı olmadan aktif edilemeyen anahtar. Hangi somut sağlayıcı adapter'larının yazılacağını plan aşamasında bana sor (öneri: SDK'sız, fetch tabanlı tek bir referans adapter + mock'lu birim testleri). Cevabım "yok" ise yalnızca arayüz, registry, ayar yapısı ve "yapılandırılmamış" durumu teslim edilir; bu durumda UI bunu açıkça gösterir, sahte başarı göstermez.
- Kimlik bilgilerinin saklanması: admin panelinden girilen API anahtarları veritabanında AES-256-GCM ile şifrelenir (anahtar NOTIFICATION_SECRETS_KEY env'inden; rotasyona uygun anahtar sürümü alanı). Değerler bir kez yazılır, sonra tekrar okunamaz; UI yalnızca maskeli son 4 karakteri gösterir. Bu değerler hiçbir zaman istemciye, loglara veya audit log diff'ine düşmez.
- Gizlilik: SMS/WhatsApp mesajlarında kişisel veri ve içerik metni yok; yalnızca olay özeti + admin paneline link.
- In-app arayüz: admin header'ında okunmamış sayılı zil, açılır son bildirimler listesi, /admin/notifications sayfası (filtre, okundu/okunmadı, tümünü okundu işaretle, deep link), teslim kayıtları sayfası (kanal, durum, hata, yeniden dene). Güncelleme yalnızca admin sayfalarında ve sekme görünürken çalışan hafif polling ile (yeni realtime altyapısı kurma; mevcut bir Supabase Realtime kullanımı varsa değerlendir ve öner).
- Alıcı yapısı genel olsun: aynı motor yazarlara giden blog durum e-postalarında da kullanılır.
- Kabul: her olay türü için tercih matrisi doğru uygulanır (birim testi); outbox atomikliği (mutation geri alınırsa bildirim oluşmaz) testli; yapılandırılmamış kanal SKIPPED olarak kaydedilir ve hata üretmez; secret'ların hiçbir yanıtta dönmediği testli.

### G7 — Audit Log (Kim, Ne, Ne Zaman, Nereden)

Standart (uygula):

- AuditLog kaydı: id, occurredAt (UTC), actorId (nullable), actorType (USER | ADMIN | SYSTEM | CRON | ANONYMOUS), actorRole (o anki rol), action (noktalı fiil: blog_post.approved, user.banned, comment.hidden, settings.notification_channel_updated, auth.login_failed vb. — tip güvenli katalog), targetType, targetId, outcome (SUCCESS | FAILURE | DENIED), reason/note, changes (JSON: alan bazlı before/after; parola, token, secret, API anahtarı gibi alanlar merkezi bir redaksiyon listesiyle maskelenir), requestId (korelasyon kimliği; proxy'de üretilip istek boyunca taşınır), ipAddress, userAgent, metadata (JSON).
- Yazma: tek bir merkezi servis (lib/audit/*, server-only); mutation ile aynı transaction içinde yazılır. Aksiyonlarda dağınık log çağrıları yerine guard/servis katmanına entegre bir yardımcı kullan. Yetkisiz denemeler (DENIED) ve doğrulama hataları da kaydedilir (spam'e karşı örnekleme/rate limit ile).
- Kapsam: tüm admin ve moderatör aksiyonları; kullanıcıların içerik aksiyonları (blog oluşturma/gönderme/düzenleme/silme, yorum, beğeni hariç tutulabilir — gerekçelendir); auth olayları (giriş başarılı/başarısız, çıkış, şifre sıfırlama isteği ve tamamlanması, sosyal hesap bağlama/ayırma, onboarding tamamlama); kullanıcı adı değişimi; ayar değişiklikleri; medya yükleme/silme; bildirim kanalı yapılandırması (değerler maskeli); dışa aktarma işlemleri; sistem/cron işleri.
- Değiştirilemezlik: uygulama kodunda update/delete yolu yok; ayrıca DB seviyesinde UPDATE ve DELETE'i engelleyen trigger (saklama süresi temizliği hariç, o da ayrı ve kayıtlı bir yoldan). Tamper-evidence için hash zinciri (her kaydın önceki kaydın hash'ini içermesi) ekleyip eklememeyi maliyet/fayda ile değerlendir ve öner.
- Saklama: admin ayarından süre (varsayılan 12 ay); süresi dolanların temizliği cron ile ve kendisi bir SYSTEM audit kaydı üretir. KVKK notu: IP ve user agent güvenlik amacıyla saklanır; amaç ve süre docs/audit-log.md içinde dokümante edilir.
- Admin arayüzü: /admin/audit — filtreler (aktör, aksiyon, hedef türü/ID, sonuç, tarih aralığı, IP), arama, cursor tabanlı sayfalama, kayıt detayında before/after diff görünümü, CSV/JSON dışa aktarma (kendisi loglanır). Kullanıcı detay ve blog yazısı detay sayfalarında "Geçmiş" sekmesi (ilgili kayıtların zaman çizelgesi).
- İndeksler: (occurredAt), (actorId, occurredAt), (targetType, targetId, occurredAt), (action, occurredAt).
- Kapsam dışı: uygulama hata logları için ayrı bir log toplama altyapısı kurma; Vercel loglarında kalır.
- Kabul: kritik aksiyonların her biri için "aksiyon yapıldığında doğru alanlarla tek audit kaydı oluşur" entegrasyon testleri; redaksiyon testi; DB trigger'ının UPDATE/DELETE'i engellediği testi.

### G8 — Dil Değiştirici: Kayan Switch

- Mevcut dil butonunu TR/EN arasında kayan bir toggle'a dönüştür. Mevcut sayfa yolunu ve query parametrelerini koruyarak locale değiştirir (next-intl navigation API'leri). role="switch" veya role="radiogroup" ile erişilebilir (hangisinin uygun olduğunu gerekçelendir), klavyeyle çalışır, görünür focus, ekran okuyucu etiketi, prefers-reduced-motion'da animasyonsuz, masaüstü ve mobil menüde tutarlı. Layout shift üretmez.

### G9 — Auth Sayfalarında i18n, Placeholder ve Form Kalitesi

- Register, login, forgot password, reset password (yeni şifre), onboarding sayfalarındaki tüm input'lara her iki dilde placeholder; görünür label'lar; doğru type ve autocomplete değerleri (email, username, name, new-password, current-password).
- Hata mesajları: Supabase Auth hata kodlarını (error.code; ör. invalid_credentials, email_not_confirmed, user_already_exists, weak_password, same_password, over_email_send_rate_limit, otp_expired) tek bir eşleme tablosuyla i18n anahtarlarına çevir; bilinmeyen hata için genel mesaj. Ham sağlayıcı mesajı asla kullanıcıya gösterilmez. Login hataları hesap varlığını sızdırmaz. Zod doğrulama mesajları da i18n'li.
- Auth sayfalarının tamamını tara: yanlış dilde kalan metinler, eksik/yanlış çeviriler, tutarsız terminoloji — hepsini düzelt.
- tr.json ve en.json anahtar eşitliğini ve auth formlarındaki placeholder varlığını doğrulayan otomatik test ekle.

### G10 — Profil Sayfasının Yeniden Tasarımı

- Referans kalıp: GitHub / Vercel / Linear hesap ayarları — üstte kimlik kartı (avatar, görünen ad, @kullanıcıadı, rol rozeti, katılım tarihi), altında bölümlere ayrılmış ayarlar (masaüstünde sol menü, mobilde sekmeler veya akordeon):
  - Profil: avatar (G3 görsel pipeline'ı ile), ad, kullanıcı adı (müsaitlik kontrolü + bekleme süresi bilgisi), görünen ad tercihi (canlı önizleme ile), bio.
  - Hesap: e-posta, şifre değiştirme (yalnızca şifreli hesaplarda), bağlı hesaplar (G1).
  - Yazılarım: G3'teki durum listesi ve kota göstergesi.
  - Etkileşimlerim: beğeniler ve yorumlar (mevcut "beğeniler" sayfası varsa buraya entegre et, yönlendirme koru).
  - Bildirim tercihleri: yazarın blog durum e-postaları.
  - Güvenlik: diğer oturumlardan çıkış (signOut scope: others).
  - Tehlikeli bölge: hesabı silme (onaylı, G4'teki anonimleştirme mantığı).
- Mevcut tasarım sistemine (token'lar, shadcn bileşenleri, tipografi) uy; yeni görsel dil icat etme. Uygulamadan önce bölüm yapısını ve yerleşimi (masaüstü ve mobil için metin tabanlı wireframe) bana sun ve onay al.
- Her bölüm bağımsız kaydedilir; kaydetme durumu, hata ve başarı geri bildirimi, kaydedilmemiş değişiklik uyarısı; skeleton yükleme durumları.

---

## 3. Fazlar (bağımlılık sırası)

Faz 0 — Keşif ve Plan (kod yok)

- Bölüm 0.1'deki keşif, mevcut durum raporu, tam şema diff'i, yol haritası, bağımlılık önerileri, karar noktalarına önerilerin. Onay bekle.

Faz 1 — Veritabanı ve Şema

- Tüm yeni model ve alanlar tek bir tutarlı tasarım olarak: Profile genişletmeleri (username, displayNamePreference, onboardingCompletedAt, rol enum'u, ban alanları, tur/rehber işaretleri), BlogPost genişletmeleri + BlogPostRevision, MediaFile sahiplik/scope alanları, kota/sayaç yapısı, ayarlar (limitler, saklama süreleri), NotificationEvent, Notification, NotificationDelivery, NotificationPreference, NotificationChannelConfig (şifreli alanlar), AuditLog + immutability trigger, indeksler.
- İsimli migration'lar, mevcut veriyi koruyan veri taşıma script'leri (dry-run), seed güncellemesi. Production'a uygulama adımlarını bana sun.
- Kalite kapısı.

Faz 2 — Backend, API ve Güvenlik

- 2a: İzin haritası + guard'lar (requireUser, requirePermission, ban/onboarding/e-posta doğrulama kontrolleri), requestId üretimi, audit log servisi ve redaksiyon. Sonraki her şey bunları kullanır.
- 2b: Auth: OAuth akışı, callback güvenliği, onboarding servisleri, kullanıcı adı servisi, Apple bayrağı, hata kodu eşleme.
- 2c: Görsel pipeline + SSRF guard + kota servisi + medya izolasyonu.
- 2d: Blog domain servisi: durum makinesi (izinli geçişler tek yerde tanımlı ve testli), revizyonlar, sanitizasyon, onay akışı.
- 2e: Admin servisleri: kullanıcı yönetimi, yorum/mesaj arama ve toplu işlemler.
- 2f: Bildirim motoru: olay kataloğu, outbox, dispatcher, kanallar, şifreli yapılandırma, cron/retry.
- Her alt adımda birim + entegrasyon testleri (izin matrisi, IDOR, kota yarışı, SSRF, durum makinesi, outbox atomikliği, audit kayıtları). Kalite kapısı.

Faz 3 — Frontend / UI

- 3a: Hızlı düzeltmeler: G9 (placeholder, i18n, form kalitesi) ve G8 (dil switch'i).
- 3b: Onboarding ve profil sayfası (G1, G2, G10 — tasarım onayından sonra).
- 3c: Blog editörü, rehber turu, "Yazılarım", public /blog filtreleri ve yazar gösterimi (G3).
- 3d: Admin arayüzleri: kullanıcılar, inceleme kuyruğu + diff, yorum/mesaj arama, bildirim merkezi + tercih matrisi + kanal ayarları + teslim kayıtları, audit log görüntüleyici.
- Her ekran: boş, yükleme, hata durumları; mobil uyum; erişilebilirlik. Kalite kapısı.

Faz 4 — Test ve Build Doğrulaması

- E2E (mevcut Playwright kurulumu varsa): e-posta ile kayıt → onboarding; (mock'lanmış) OAuth sonrası onboarding yönlendirmesi; blog yazma → onaya gönderme → admin onayı → /blog'da görünme; yayındaki yazının revizyonu; kota aşımı; admin kullanıcı banlama → banlı kullanıcının aksiyonunun reddi; bildirim zili ve tercih değişikliği; audit log görüntüleme; dil switch'inin yolu koruması; iki dilde auth sayfalarında placeholder ve çevrilmiş hata mesajları.
- Erişilebilirlik taraması (axe) yeni sayfalarda; Lighthouse ile public /blog ve blog detay sayfalarında önce/sonra karşılaştırması (Core Web Vitals gerilememeli).
- Tam lint, type-check, tüm testler, production build. Konsol hatası ve hydration uyarısı olmamalı.
- Dokümantasyon (İngilizce): docs/auth-setup.md, docs/community-blog.md (akış, durum makinesi, limitler), docs/notifications.md (mimari, olay kataloğu, yeni kanal/sağlayıcı ekleme rehberi), docs/audit-log.md (şema, aksiyon kataloğu, saklama, KVKK), .env.example güncellemesi.
- Son rapor: yapılanlar, testler, benim yapmam gereken manuel adımlar (Supabase sağlayıcı ayarları, env değişkenleri, Vercel cron, Resend domain/şablon kontrolü, production migration'ları), açık konular.

---

## 4. Kapsam Dışı (yapma)

- Kullanıcılar için iki dilli yazı desteği, kullanıcıların etiket oluşturması, ayrı bir topluluk sayfası.
- Kullanıcılara yönelik genel bir in-app bildirim merkezi (yalnızca blog durum e-postaları ve "Yazılarım" durumu).
- Websocket/realtime altyapısı kurmak, harici log toplama (ELK, Datadog vb.) entegrasyonu.
- Onay almadan yeni ücretli servis, yeni harici sağlayıcı hesabı veya büyük bağımlılık eklemek.
- Mevcut tasarım dilini (renk paleti, tipografi) değiştirmek.

---

## 5. Karar Noktaları (karar vermeden önce bana sor, önerini gerekçesiyle sun)

1. Prisma şema diff'inin son hali ve production'a uygulanacak migration/veri taşıma adımları.
2. Mevcut kullanıcılar için otomatik kullanıcı adı üretim sonuçları (dry-run).
3. SMS/WhatsApp için somut referans adapter yazılıp yazılmayacağı ve hangi sağlayıcı için.
4. Audit log için hash zinciri (tamper-evidence) eklenmesi.
5. Yorum/mesaj araması için ILIKE mi, pg_trgm mi, full-text search mi.
6. Bildirim özetleri ve retry için cron sıklığı (hosting planına bağlı).
7. Varsayılan kota ve limit değerlerinde değişiklik önerin varsa.
8. Profil sayfası bölüm yapısı ve wireframe'i.
9. Herhangi bir yeni bağımlılık.
10. Bu dokümandaki bir yaklaşım Next.js 16, Prisma 7 veya Supabase'in güncel dokümanlarıyla ya da mevcut kodla çelişiyorsa: çelişkiyi açıkla, önerini sun.

---

## 6. Tamamlanma Tanımı

- G1–G10 kabul kriterleri karşılanmış ve testlerle kanıtlanmış.
- lint, type-check, unit + integration + E2E testleri ve production build temiz.
- Public sayfalar statik/ISR kalmış, Core Web Vitals gerilememiş.
- İki dilde eksik çeviri, hardcoded metin, konsol hatası, hydration uyarısı yok.
- Hiçbir secret istemciye, loga veya audit diff'ine sızmıyor.
- Dokümantasyon ve .env.example güncel; son rapor teslim edilmiş.

İlk adımın: Faz 0 keşfini yap ve keşif raporu + planı bana sun. Onayım olmadan kod yazma.
