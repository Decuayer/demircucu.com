# İlerleme Notları (devir notu)

Son güncelleme: 2026-12-04 (Faz 10: son rapor `docs/final-report.md`). Görev dokümanı: `docs/claude-code-task.md`
(gitignored). Bu dosya oturumlar arası devir içindir. Secret değeri **içermez**; sadece hangi
dosyada veya ortamda olduklarını belirtir.

## 1. Durum özeti

| Faz / iş                         | Durum                                                                | Branch / PR                                                                     |
| -------------------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Faz 0: Keşif                     | Tamamlandı, onaylandı                                                | (PR #1 açıklamasında)                                                           |
| Faz 1: Test altyapısı ve araçlar | Tamamlandı, **merge edildi**                                         | `chore/phase-1-test-infra`, PR #1                                               |
| Hotfix: DB bağlantı havuzu       | Tamamlandı, **merge edildi**, production'da doğrulandı               | `fix/db-connection-pool`, PR #2                                                 |
| Faz 2: Güvenlik ve auth          | Tamamlandı, **merge edildi** (PR #3), production'da doğrulandı       | `feat/phase-2-security-auth`                                                    |
| Frankfurt taşıması               | **İptal** (kullanıcı kararı): Seul + Vercel `icn1` kalıyor           | —                                                                               |
| Faz 3: Veri modeli               | **Kapandı**: PR #5 (genişletme) ve PR #6 (daraltma) merge, prod      | `feat/phase-3-*`                                                                |
| Faz 4: Etiket / skill sistemi    | **Kapandı**: PR #8 merge, `migrate-tags --apply` prod'da             | `feat/phase-4-tags`, PR #8                                                      |
| Faz 5: GitHub entegrasyonu       | **Kapandı** (2026-11-25): PR #10, #11, #12 merge; prod'da doğrulandı | `feat/phase-5-github`, `fix/phase-5-pdf-legacy-dates`, `fix/pdf-safari-streams` |
| Faz 6: Görsel ve performans      | **Kapandı** (2026-11-25): PR #14, #15 merge; prod'da doğrulandı      | `feat/phase-6-images-perf`, PR #14; `docs/phase-6-close`, PR #15                |
| Faz 7: Analitik ve dashboard     | **Kapandı** (2026-11-26): PR #16, #17 merge; prod'da doğrulandı      | `feat/phase-7-analytics`, `chore/vercel-schedules`                              |
| Faz 8: Tasarım denetimi          | **Kapandı** (2026-11-28): 8A #18; 8B #19–#30; kapanış dokümanı #32   | `feat/phase-8-*`                                                                |
| Faz 9: CI/CD ve kalite kapıları  | **Kapandı** (2026-11-30): #33–#42 merge; kapanış özeti aşağıda       | `feat/project-cards` … `chore/repo-security`, #33–#42                           |
| Faz 10                           | Başlamadı                                                            | —                                                                               |

## 2. Tamamlanan işler

### PR #1 (Faz 0 ve 1) ve PR #2 (EMAXCONNSESSION hotfix)

Ayrıntılar PR açıklamalarında ve git geçmişinde. Kalıcı sonuçlar: Next 16, Prisma 7 baseline
migration `0_init`, Vitest/Playwright/CI, `lib/db/pool-config.ts` (max 3), `attachDatabasePool`,
`vercel.json` `icn1`.

### Faz 2 (bu PR)

Kararlar (kullanıcı, 2026-11-24): A = cacheComponents + partialPrefetching; B = RLS yöntem 1+2 tek
migration'da, Data API'yi kullanıcı kapatır; C = staging Supabase (`eu-west-1`); CSP = allowlist +
SRI, enforce; rate limit = Postgres, Turnstile yok; kayıt = açık, e-posta + parola; profil =
`auth.users` trigger'ı.

- **Auth:** `proxy.ts` (next-intl + Supabase oturum yenileme, `/admin` ve `/profile` yönlendirmesi),
  `lib/auth/session.ts` (istek başına tek `getUser`, `connection()` sonrası), `lib/auth/guards.ts`
  (`requireAdmin`, `requireUser`, sayfa varyantları), callback / şifremi unuttum / sıfırla / e-posta
  bekleniyor / doğrulandı sayfaları.
- **Action'lar:** hepsinde zod (`lib/validation/*`), hata kodu döner (`lib/actions/result.ts`), çeviri
  istemcide (`errors.*`, `validation.*`). Okumalar `lib/data/*` (`server-only`).
- **Cache:** `"use cache"` + `cacheTag`, `lib/cache/tags.ts` tek invalidation haritası, `updateTag`.
  Footer yılı cache'li değer. Header oturum parçası Suspense içinde. Tüm sayfalar PPR.
- **DB migration'ları:** `20261124004754_comment_moderation_and_rate_limit` (`Comment.hidden`,
  `RateLimitBucket`), `20261124004800_rls_lockdown`, `20261124004900_auth_profile_sync`.
- **Güvenlik:** sanitizer (S4), upload sertleştirme (S6), rate limit + honeypot (S7), CSP ve header'lar
  (S10), preview guard, build sırasında yazma engeli, session pooler reddi. Ayrıntı:
  `docs/security-review.md`.
- **Hata düzeltmeleri:** etiketli içerik düzenleme unique hatası (etiket isimle eşleniyor),
  deneyim bitiş tarihi temizlenemiyordu, medya silmede storage hatasında satır siliniyordu.
- **Testler:** unit 179, integration 108 (düz Postgres), supabase 16 (yerel Supabase: RLS, grant,
  Data API, trigger), E2E 31 (yerel Supabase'e karşı build).
- **CI:** build job'ı seed'li Postgres'ten SELECT-only rolle build alıyor; `supabase` job'ı (Supabase CLI,
  supabase testleri, E2E); `staging-migrate.yml`; `preview-e2e.yml`.

### Faz 3 (PR #5 genişletme, PR #6 daraltma)

Kararlar (kullanıcı, 2026-11-24): medya kolonları `MediaFile.path`'e FK (Restrict); Vestel logosu
daraltmada boşalır, kullanıcı storage'a yükleyip seçer; analitik yaklaşım (a), ham veri 90 gün,
`DailyStat` kalıcı; sapmalar kabul (`TagAlias` tablosu, `BigInt` repo id, engagement `PageView`
içinde, `SkillCategory` yerine `parentId`, `images` / `url` / `usedIn` kaldırılıyor).

- **Migration'lar:** `20261124120000_phase3_expand` (ekleme + backfill + trigger + RLS) ve
  `20261125090000_phase3_contract` (eski kolonlar `logo`, `images`, `coverImage`, `aboutPhoto`,
  `faviconUrl`, `MediaFile.url`, `usedIn` ve `_XToTag` tabloları silindi; ek dosyalarda path varsa
  eski `url` anahtarı temizlendi). Sıra: genişletme migration'ı → kod deploy → daraltma kodu deploy → daraltma migration'ı.
- **Medya:** içerik storage path tutar; URL `lib/media/url.ts` ile üretilir. Ek dosyalar
  `{name, path}` veya dış link `{name, url}`. Liste/HTML referansları `MediaUsage`'da, aynı
  transaction'da yazılır. Kullanımdaki dosya silinemez (`mediaInUse`), storage hatasında satır geri
  alınır. Elle URL ile görsel ekleme kaldırıldı (CSP ve FK ile uyumsuz).
- **Etiket:** açık join tabloları (`source`, `hidden`), sync dışı kaynaklı satırlar korunur. Ağaç
  döngüsü ve alias/slug çakışması trigger'la engelli (`app_private` şemasında).
- **Okuma:** `lib/data/present.ts` public satırları şekillendirir (görünür etiketler, `logoUrl`,
  override fallback'leri, büyük/iç alanlar hariç).
- **Testler:** unit 212, integration 131 (genişletme + daraltma replay testi dahil), supabase 16,
  E2E 33 (yeni: yükleme → path → public görsel → silme engeli). CI'daki yerel Supabase'te Storage
  açık; E2E sunucusu yerel secret key'i alıyor.
- **Production sayımı (salt okunur, 2026-11-24, `scripts/audit-media-refs.ts`, daraltmada silindi):**
  8 medya; tüm
  bucket referanslarının `MediaFile` kaydı var; 1 dış logo (Vestel); 1 ek dosya; HTML'de görsel
  yok; 12 etiket, 12 etiket bağlantısı (0 proje, 11 deneyim, 1 blog).
- **Staging:** iki migration uygulandı, `verify-db-lockdown` hepsi ok, drift yok.

### Faz 4 (PR #8, kapanış PR'ı)

Kararlar (kullanıcı, 2026-11-24): eşleşmeyen topic otomatik etiket olur ve hemen görünür (manuel
kuyruk yok), hatalar admin "Etiketler" sayfasında düzeltilir; önerilen ağaç başlangıç taksonomisi
(`lib/tags/taxonomy.ts`); GitHub dilleri `source: LANGUAGE`, %10 eşiği; bilinen yazım hataları alias;
`SiteSettings.skills` silinmez, içeriği etikete taşınır; GitHub topic düzeltmesi yapılmayacak.

- **Çekirdek:** `lib/tags/normalize.ts` (canonicalize, resolveTag; %100 test), `taxonomy.ts` (yalnızca
  etiket oluşturulurken uygulanır, admin düzenlemelerinin üzerine yazmaz), `languages.ts`,
  `service.ts` (`TagResolver`: çözümle/oluştur + ataları; `mergeTags`; `deleteUnusedTag`), `tree.ts`.
- **Admin:** `/admin/tags` (ağaç, arama, yeniden adlandırma, slug değişince eski slug alias olur, alias
  ekle/kaldır, birleştir, gizle, skill değil, üst etiket ve sıra). Sürükle-bırak yerine üst etiket
  seçimi + yukarı/aşağı. Formlarda yeni `TagSelector` (alias ile arama, oluşturma diyaloğu,
  GitHub/dil etiketleri kilitli, yalnızca o içerikte gizlenir). Ayarlar'daki yüzdelik skill editörü
  kaldırıldı (kolon duruyor).
- **Public:** `/skills`, `/skills/[slug]` (alt dal içeriği, ilk/son kullanım, ilgili skill'ler, alias →
  301), tüm chip'ler tıklanabilir (kartlarda stretched link), `?skill=` / `?tag=` filtreleri,
  Hakkımda'da etiket ağacı, `sitemap.xml` (yalnızca yayımlanmış içerik). Popover yapılmadı.
- **Cache:** yeni `tags` etiketi; içerik değişimi `tags`'i, etiket değişimi tüm içerik etiketlerini
  geçersizleştirir.
- **Taşıma:** `scripts/migrate-tags.ts` (varsayılan dry-run, transaction + rollback; `--apply`).
  Mantık `lib/tags/migrate.ts`, idempotent (testli).
- **Kullanılmayan:** `UnmappedTopic` tablosu (otomatik oluşturma kararıyla gereksiz). Silme kararı
  Faz 5'te verilecek (kullanıcı kararı).
- **Production taşıması (2026-11-24, kullanıcı çalıştırdı):** dry-run sonra `--apply`. Birleştirme 0;
  slug düzeltme 2 (`c-` → `cpp`, `linux-kernel-` → `linux-kernel`); taksonomi 7; kopya çeviri temizliği
  5; `SiteSettings.skills`'ten 13 etiket; 8 üst düğüm; toplam 33 etiket. Script önce ortak
  `createPrismaClient`'ın transaction-pooler kontrolüne takıldı (`DIRECT_URL` session pooler);
  kendi tek bağlantılı havuzuyla düzeltildi (`cecabc7`).
- **Kapanış düzeltmesi:** deneyim liste ve detay sayfaları `logoUrl`'i hiç göstermiyordu (detayda sabit
  ikon). İkisi de logoyu gösteriyor; E2E testi eklendi (admin yükler → liste ve detayda görsel).
- **Testler:** unit 283, integration 180, supabase 16, E2E 41. `admin-media` E2E bir kez zaman aşımına
  düştü (paralel yük), tekrarlarda geçti.

### Faz 5 (PR #10, kapanış PR'ları #11 ve #12)

Kararlar (kullanıcı, 2026-11-24): tetikleyici GitHub App webhook + admin butonu + günlük cron
(Vercel Hobby); kapsam: fork/arşiv hariç (admin'den açılabilir), ilk içe aktarma taslak, sonradan
açılan repo açıklama + README varsa otomatik yayında; Mermaid tarayıcıda lazy; limit görsel 10 MB,
PDF 25 MB (aşan mirror edilmez, GitHub linki); README orijinal dilde, TR sayfada TR override özet
yoksa GitHub açıklaması; `UnmappedTopic` silindi; eşlemeyi kullanıcı çalıştırdı.

- **Migration:** `20261126090000_phase5_github` (`UnmappedTopic` silinir, boş değilse durur;
  `ProjectDocument.mediaFileId` nullable + `htmlUrl`; `Project.readmeVersion`;
  `GithubSyncSettings` tek satır, `autoPublishAfter` = migration anı; RLS açık).
- **Senkron:** `lib/github/*` (auth: App / PAT / anonim; ETag, sayfalama, backoff; `sync.ts`
  idempotent; 240 sn bütçe, PARTIAL ile devam). Ayrıntı ve kurulum: `docs/github-sync.md`.
- **README / mirror / PDF:** sanitize sonrası güvenli dönüşümler; görseller ve PDF'ler
  `media/github/{repo}/{sha256}.{ext}`; SVG PNG'ye çevrilir. pdf.js dosyaları `public/pdfjs`
  (build öncesi kopyalanır, gitignore). CSP'ye yalnızca badge host'ları eklendi.
- **UI:** proje detay (README sekmesi, TOC, dokümanlar, galeri, dil çubuğu), doküman sayfası,
  liste filtreleri (`?skill`, `?lang`, `?q`, `?sort`), admin senkron paneli, medya kaynak/repo
  filtresi ve kullanılmayan GitHub medyası temizliği. GitHub projeleri silinemez (yayından kaldırılır).
- **Testler:** unit 403, integration 187 (senkron: idempotans, override/manuel etiket koruma,
  rename + 301, kaybolan repo, otomatik yayın, hata kaydı), E2E 43 (README + Mermaid + PDF CSP
  altında, admin paneli).
- **Bucket:** limit 25 MB'a çıkıyor (`ensure-storage-bucket.ts --apply`, staging ve prod).
- **Staging:** Phase 5 migration'ı merge'den önce uygulandı (Preview build staging'i okuyor;
  yeni kolonlar olmadan `ColumnNotFound` veriyordu). Lockdown ok.
- **CI düzeltmeleri:** README testlerinde Shiki ilk kurulumu `beforeAll`'da (5 sn sınırı aşılıyordu);
  `lib/projects` testleri eklendi (kapsama ratchet'in 0,01 altına düşmüştü); Supabase job'ında
  geçici port aralığı 60000-65000 (543xx portlarıyla çakışma).
- **Devreye alma (2026-11-24, kullanıcı):** `link-existing-projects --apply` 14 proje (çakışma yok;
  Game Catalog ve NetMonitor isimle, `githubUrl` repo adresiyle düzeldi), GitHub App kuruldu (All
  repositories), PR #10 merge, ilk senkron, projeler yayımlandı, webhook testi çalıştı.
  `feng497-smart-corridor` `autoPublishAfter`'dan 23 sn önce açıldığı için taslak geldi, kullanıcı
  yayımladı; `personal-portfolio` yayından kaldırıldı. 27 projenin 18'i yayında.
- **Kapanış düzeltmeleri:**
  - Doküman sayfası ve proje sayfasında Dokümanlar sekmesi bazı tarayıcılarda "This page
    couldn't load": pdf.js 6'nın modern derlemesi `Map#getOrInsertComputed` gibi çok yeni
    built-in'leri polyfill'siz çağırıyor. Turbopack `resolveAlias` ile `pdfjs-dist` → legacy
    derleme, worker da legacy (`copy-pdfjs-assets.mjs`).
  - Hydration hatası (#418): sunucu (UTC) ve tarayıcı (yerel saat dilimi / varsayılan dil) farklı
    tarih basıyordu (Tatum: 22:34 UTC push). `lib/format-date.ts` (sayfa dili, `Europe/Istanbul`);
    proje, deneyim ve blog tarihleri.
  - Aynı hata Safari'de devam etti (PR #11 sonrası, 2026-11-25): legacy derleme de
    `ReadableStream` async iterasyonunu (metin katmanı `getTextContent`, Safari'de yok) ve
    `Promise.withResolvers`'ı (Safari < 17.4) polyfill etmiyor; react-pdf 10 hatayı en yakın error
    boundary'ye fırlattığı için tüm sayfa düşüyordu. `lib/pdf/polyfills.js` viewer'da pdf.js'ten
    önce yükleniyor ve worker'ın başına ekleniyor; `ViewerBoundary` artık bir PDF hatasında
    sadece viewer'ı "Doküman yüklenemedi + indir" ile değiştiriyor. Prod'da tek tek built-in
    silerek doğrulandı (yalnızca bu ikisi çökertiyor). PR #12 merge; kullanıcı Safari'de doküman sekmesini ve README
    doküman linkini doğruladı (2026-11-25).
  - E2E: yeni built-in'leri silinmiş tarayıcıda PDF (metin katmanı ve README linkinden geçiş dahil), İstanbul saat dilimi + UTC sunucu (`TZ=UTC`),
    seed'lerde UUID ve projeyi en son yayımlama (paralel prefetch yarışı). İki regresyon testi
    düzeltme olmadan başarısız oldu, düzeltmeyle geçti.
- **Testler (kapanış):** unit 422, integration 187, E2E 45; 3x tekrarlı yük çalıştırmalarında 270
  testten yalnızca `admin-media` deneyim logosu testi bir kez 15 sn sınırını aştı (Faz 4'ten beri
  bilinen yük kaynaklı zaman aşımı).

### Faz 6 (PR #14)

Ölçüm ve önce/sonra tablosu: `docs/performance-report.md`.

- **Ölçüm (önce, prod):** en kötü sayfalar Hakkımda 66 (3,9 MB ham foto, LCP 24 sn), Deneyim 62
  ve proje detay 55 (framer-motion `opacity: 0` → render gecikmesi 16–18 sn). Kırık görsel: yalnızca
  CSP'ye takılan GitHub workflow badge'i. Ek bulgu: sitemap `http://` basıyor (Vercel
  `NEXT_PUBLIC_APP_URL`).
- **Upload:** imzalı doğrudan yükleme (`/api/upload/sign` → tarayıcı `incoming/<uuid>`'e koyar →
  `/api/upload` doğrular). `lib/media/ingest.ts`: sharp (EXIF/GPS her zaman silinir, en uzun kenar
  2400 px), `width/height/blurDataUrl`, `<folder>/<sha256>.<ext>`, aynı içerik aynı `MediaFile`.
  Limit görsel 10 MB, PDF 25 MB. Görsel işleme mirror ile ortak (`lib/media/image.ts`).
- **next/image:** `lib/media/image-config.ts` (yalnızca proje bucket path'i + GitHub avatar, AVIF/WebP,
  `qualities: [75]`, 31 gün TTL, yerel Supabase için `dangerouslyAllowLocalIP`). Logolar, profil
  fotoğrafı (`preload`, blur), galeri, admin medya ve önizlemeler. HTML içi görseller (README, blog,
  bio, açıklamalar) `lib/media/html-images.ts` ile `width/height` + optimizer `srcset` + lazy.
- **Editör:** `window.prompt` yerine medya kütüphanesi seçici (ara, yeni yükle) ve link diyaloğu;
  metinler i18n.
- **Render / bundle:** framer-motion kaldırıldı, CSS `.enter` / `.reveal` (scroll-driven), reduced
  motion'da kapalı. Ana sayfa, Hakkımda, deneyim ve proje detay server component. Font `swap`, mono
  preload yok.
- **Diğer:** CSP `img-src` `https://github.com` (workflow badge); `getAppUrl` Vercel'de `http`
  değerini `https`'e yükseltir.
- **Script'ler:** `scripts/check-media.ts` (salt okunur rapor, kırıkta çıkış 1),
  `scripts/backfill-media-meta.ts` (Faz 6 öncesi yüklemelere boyut + blur; varsayılan dry-run,
  `--apply`, idempotent; dosyalara dokunmaz). Yerelde dry-run → apply → tekrar 0 doğrulandı.
- **CI düzeltmesi:** E2E sunucusuna yerel Supabase URL'i verilmiyordu; `next start`
  `next.config.ts`'i yeniden okuduğu için optimizer'ın izinli Storage host'u boş kaldı ve her medya
  görseli 400 döndü (yerelde `.env.local` sağladığı için görünmedi). `playwright.config.ts`
  düzeltildi; `.env.local` olmadan yerelde doğrulandı.
- **Devreye alma (2026-11-25, kullanıcı):** prod `check-media` kırık yok; `backfill-media-meta`
  dry-run sonra `--apply` (8 görsel). Merge sonrası prod Lighthouse 99–100 (önce 55–90), 107 sayfada
  kırık görsel yok, sitemap `https`. Vercel Production `NEXT_PUBLIC_APP_URL` `https://` yapıldı;
  admin'den imzalı upload denendi, geçti (2026-11-26, kullanıcı).
- **Testler:** unit 440, integration 187, E2E 49 (yeni: tüm sitemap'te kırık/optimize edilmemiş
  görsel yok; README görseli AVIF/WebP + srcset; imzalı upload yetkisi; admin logo akışları imzalı
  upload üzerinden).

### Faz 7 (PR #16, Schedules PR #17)

Kararlar (kullanıcı, 2026-11-26): DNT/GPC gönderen ziyaretçi hiç kaydedilmez; `/privacy` iki dilde,
footer'da link, metin yayından önce onaylanacak; grafikler shadcn chart (recharts); `isbot` ve
`ua-parser-js`; özet cron'u 00:15 UTC, mevcut `CRON_SECRET`. Şema değişikliği yok (Faz 3 tabloları
yeterli), yeni env yok. Ayrıntı: `docs/analytics.md`.

- **Toplama:** `<Analytics />` (layout, Suspense içinde) → `POST /api/track` (view, engagement,
  outbound). Aynı köken, zod, 4 KB; DNT/GPC, bot (HeadlessChrome dahil), prefetch, admin → 204 ve
  yazma yok; `after()` içinde rate limit (`track-ip` 60/dk) ve kayıt. Yalnızca yayımlanmış içerik
  ve bilinen sayfalar sayılır. Ziyaretçi = günlük tuz + IP + UA SHA-256; 30 dk tekilleştirme (dil
  fark etmez), 30 dk oturum. Proje/canlı/doküman linkleri `data-track` ile.
- **Özet:** `/api/cron/analytics` (00:15 UTC): biten her gün tek transaction'da `DailyStat`'a
  (boş gün için de işaret satırı), kaçan günleri tamamlar, idempotent; `BlogPost.viewCount` eski
  değerinin üzerine günlük artar; 90 günden eski ham satırlar (yalnızca özetlenmiş günler) ve
  geçmiş günlerin tuzları silinir. Dashboard aynı saf `aggregate()`'i özetlenmemiş günlere uygular.
- **Dashboard:** `/admin` (tarih aralığı + önceki dönem, KPI'lar, içerik sayıları, son
  senkron, grafikler, en çok görüntülenenler, kırılımlar, son mesaj/yorum/senkron),
  `/admin/analytics`, `/admin/analytics/[tür]/[id]`, `/admin/analytics/pages?path=`, CSV
  (`/api/admin/analytics/export`). Okumalar 1 dk cache, hepsi `requireAdmin`. Mesajlar sayfası:
  tıklayınca açılır ve okundu olur, dashboard linki mesaja gider (`setContactMessageRead`).
- **Gizlilik:** `/privacy` (TR/EN, `privacy.*` mesajları), footer linki, sitemap. Metni kullanıcı
  onayladı (2026-11-26): veri sorumlusu Demir Cücü, yurt dışında işleme (Vercel ABD, Supabase Seul),
  NEXT_LOCALE yalnızca dil tercihi için zorunlu çerez. `ua-parser-js` 1.x onaylı.
- **Zamanlanmış işler (2026-11-25):** Panelin yeni "Schedules" sayfası `crons` ile tanımlanan
  işleri göstermiyordu; cron'lar kayıtlıydı ve çalışıyordu (prod'da `GithubSyncRun` CRON kaydı
  2026-11-25 03:34 OK; `/api/cron/analytics` elle tetiklendi, 2026-11-24 için işaret satırı
  yazıldı). `vercel.json` `crons` → `schedules` (`github-sync`, `analytics`; `path` + `GET`, route
  kodu ve `CRON_SECRET` kontrolü aynı). Hobby: 15 dk jitter; runtime logları ~30 dk tutuluyor,
  çalışma geçmişi Schedules sayfasında. Özel (`handleSchedule`) fonksiyonlara geçiş yapılmadı.
- **Devreye alma (2026-11-26, kullanıcı):** PR #16 ve #17 merge; admin dışı ziyaretlerin verisi
  dashboard'a geliyor; Schedules'ta `github-sync` ve `analytics` active.
- **Testler:** unit 530, integration 222, E2E 54 (yeni `e2e/analytics.spec.ts` 6 test).
  Coverage eşikleri yükseldi.

### Faz 8A (`feat/phase-8-design`)

Kararlar (kullanıcı, 2026-11-26): public sayfalar prod'dan, admin/auth/profil yerel E2E
build'inden; `@axe-core/playwright` dev bağımlılığı; ekran görüntüleri gitignore'daki
`audit-screenshots/` (+ yerel `index.html` galeri), kritik birkaç görsel `docs/design-audit/`.

- **Araç:** `playwright.audit.config.ts` + `audit/` (54 sayfa × 1440/768/375; axe WCAG 2.2 AA,
  konsol, taşma, görsel, başlık, klavye focus, EN'de Türkçe metin, küçük dokunma hedefi),
  `scripts/design-audit-gallery.ts`. Sitenin koduna dokunulmadı.
- **Rapor:** `docs/design-audit.md` (12 öne çıkan bulgu, site geneli, sayfa bazında, 2.3 durumu,
  içerik notları, tasarım yönü önerisi, 10 karar sorusu).

### Faz 8B (küçük PR'lar)

Kararlar (kullanıcı, 2026-11-26): rapor onaylandı; 1a tek violet, 2a sistem teması + düğme, 3a Geist,
4a yeni ana sayfa, 5a CV + 6a konum (tek migration, yedek + dry-run ile onaya), 7b otomatik kapak +
admin seçimi, 8a `/api/track` nötr yola (eski yol bir süre çalışır), 9a tüm formlarda uyarı, 10a
hobiler küçük. İçerik notlarını kullanıcı admin'den düzeltir. Sıra: önce erişilebilirlik ve hata
sayfaları.

- **PR 1 (`fix/phase-8-a11y-errors`):** adsız buton/linkler (mobil menü, mobil giriş linki, admin
  ikon düğmeleri, proje kartı ikonları, editör araç çubuğu `aria-pressed` ile), etiketsiz form
  alanları ve `Switch`'ler, editör alanının adı, TagSelector `aria-controls`, gezinme
  landmark'larının adları, "İçeriğe geç" linki, README kod bloklarına klavye odağı, sekme paneli
  focus halkası; `[locale]/not-found` + catch-all (`[...rest]`), `[locale]/error`, `global-error`,
  `[locale]/loading`; admin tarihlerinde hydration hatası (`formatDate`, sabit saat dilimi);
  `Permissions-Policy`'den tanınmayan iki özellik; TipTap çift `link` eklentisi. Yerel denetimde
  düzeltilen kurallar 0'a indi (`button-name` 281 → 0, `label` 72 → 0, hydration #418 9 → 0).
  PR #18 ve #19 merge (2026-11-26); prod public sayfalarda `link-name` 66 → 0, `button-name` 24 → 2
  (PDF indirme düğmesi, PR 2'de düzeltildi), `Permissions-Policy` uyarıları 150 → 0.
- **PR 2 (`feat/phase-8-cv-location`):** migration `20261127090000_phase8_cv_location`
  (`SiteSettings.cvPathTr/cvPathEn` → `MediaFile.path` FK Restrict, `Experience.locationTr/En`).
  Kullanıcı iki CV alanını onayladı (EN yoksa TR, TR yoksa EN). Admin Ayarlar → Hakkımda'da PDF
  yükleme (`PdfUpload`), yalnızca `application/pdf` kabul (action'da kontrol); Hakkımda ve ana
  sayfada "CV indir"; deneyim formunda konum, liste ve detayda gösterim. PR #20 merge, kullanıcı
  prod'da doğruladı.
- **PR #21 (`fix/preview-e2e-trigger`):** `staging-migrate.yml`'in `environment: staging` kaydı
  Preview E2E'yi tetikleyip testleri Actions iş sayfasına karşı çalıştırıyordu; iş artık yalnızca
  `vercel[bot]` deployment'larında ve `*.vercel.app` adresinde çalışıyor.
- **PR 3 (`feat/phase-8-theme`):** onaylı token'lar (zinc + tek violet; `--link` light violet-700 /
  dark violet-400; buton violet-600; dark `--border` kullanıcı isteğiyle zinc-700, `--input`
  zinc-600; light `--destructive` red-700). `next-themes` (sistem varsayılan, FOUC yok, header'da
  Açık/Koyu/Sistem menüsü). ~300 sabit `violet-/cyan-`/gradyan sınıfı token'a çevrildi; isim
  `--link` (1a), grafiklerde ikinci seri nötr + kesikli (2a). Kart/footer başlıkları `h2`, README
  `h1` → `h2[data-readme-h1]`, dark kod yorumu rengi CSS ile 5,3:1. Masaüstü menü 768 px'te taşmasın
  diye `lg`'den itibaren. Kullanıcı içeriğindeki başlık sırası (blog/deneyim gövdesi) içerik notu.
  PR #22 merge; kullanıcı prod'da tema menüsünü, seçimin korunmasını ve input kenarlarını doğruladı.
- **PR 4 (`feat/phase-8-home`):** kararlar (kullanıcı, 2026-11-26): 4a bölüm sırası, tanıtım için yeni
  `heroIntroTr/En`, yalnızca öne çıkan projeler, `Tag.featured` (işaretli yoksa kullanım sayısına göre
  ilk 12). Migration `20261128090000_phase8_home` (yedek, staging, prod; lockdown ok, diff boş).
  Hero: selam bir kez (ayardaki başlık selamla başlıyorsa kırpılır), unvan, tanıtım, CTA'lar (İletişim,
  CV, GitHub, LinkedIn). Projeler: kapak = admin görseli → README'nin ilk gerçek görseli → baş harfli
  yer tutucu; logo/kare görseller `contain`; ızgara 1 = geniş kart, 2/4 = 2 sütun, 3 = 3 sütun (en
  fazla 4). Deneyim: son 3, süre ve konum. Skill'ler: chip'ler. Yazılar: tarihe göre son 3, okuma
  süresi kelime/200 (blog listesi ve detayda da). "Birlikte Çalışalım" ve Ayarlar'daki CTA kartı
  kaldırıldı (kolonlar duruyor). Admin: "Ad Soyad (hero)" + ipucu, tanıtım metni, Etiketler'de
  "Öne çıkan". PR #23 merge; kullanıcı içerik ayarlarını admin'den yaptı (2026-11-27).
- **SEO planı (onaylı, 2026-11-27):** üç küçük PR: analitik yolu, admin mobil menüsü, SEO. Kararlar:
  yol `/api/e`, eski `/api/track` 30 gün çalışır, OG görseli koyu kart + violet, Geist TTF repoda,
  hreflang `x-default` → `en`.
- **PR 5 (`feat/analytics-endpoint-path`):** tracker `POST /api/e`; `app/api/track/route.ts` aynı
  handler'ı yeniden dışa aktarıyor. **2026-12-27'den sonra bu dosya silinecek** (ayrı küçük PR).
  Yerelde tüm worker'larla E2E çalışınca ağır admin testleri yük kaynaklı zaman aşımına düşebiliyor
  (`admin-media`, admin axe, GitHub yayından kaldırma); ikisine süre verildi, `--workers=2` ile hepsi
  geçiyor. PR #24 merge; kullanıcı prod'da `/api/e` kayıtlarını doğruladı (2026-11-27).
- **PR 6 (`feat/admin-mobile-nav`):** `md` altında admin içeriğinin üstünde yapışkan çubuk ("Admin
  menüsü" düğmesi + geçerli bölüm); soldan Sheet, aynı gezinme bileşeni (`aria-current`),
  bağlantıda kapanır, Escape ile kapanıp odak düğmeye döner. Menüde sabit "Medya" metni i18n'e
  geçti. Dashboard/analitik KPI kartları mobilde 2 sütun, tek kalan son kart iki sütuna yayılır.
- **PR 7 (`feat/seo`):** `lib/seo/metadata.ts` (`pageMetadata`: canonical sayfa dilinde,
  `alternates.languages` tr/en + `x-default` → **en** (kullanıcı kararı), Open Graph, Twitter
  `summary_large_image`, ayarlarda X/Twitter varsa `creator`). Tüm public sayfalarda metadata;
  giriş/kayıt, profil ve admin `noindex, nofollow` (layout'larda). `app/robots.ts`: production'da
  `/api/`, `/*/admin`, `/*/auth`, `/*/profile` engelli + sitemap; diğer ortamlarda her şey engelli.
  Sitemap'te `x-default`. OG görselleri `next/og` (koyu kart + violet, Geist TTF `assets/fonts`,
  OFL): site geneli `app/[locale]/opengraph-image.tsx`; proje, blog, deneyim, skill için segment
  dosyaları; proje dokümanı projenin kartını kullanır. Not: sayfanın kendi `openGraph`'ı üst
  segmentin görselini ezer ve dosya tabanlı görsel yalnızca kendi segmentinde geçerli; bu yüzden
  `pageMetadata` `image: "own" | { path }` alır. JSON-LD (`lib/seo/json-ld.ts`, `<`/`>`/`&`
  kaçışlı): ana sayfa `WebSite` + `Person`, Hakkımda `ProfilePage`/`Person`, blog `BlogPosting`,
  proje `SoftwareSourceCode`, detaylarda `BreadcrumbList`. PR #25 ve #26 merge; kullanıcı
  LinkedIn Post Inspector, Rich Results Test ve schema validator ile doğruladı, sitemap Search
  Console'a eklendi (2026-11-27).
- **PR 8 (`feat/experience-timeline`):** kararlar 1a (süre takvim ayı, iki uç dahil, LinkedIn gibi:
  Haz–Tem = 2 ay), 2a (aynı şirketteki roller ayrı kayıt), 3b (toplam süre yok); İngilizce
  "1 yr 3 mos". `/experience` her genişlikte tek sütun: masaüstünde solda tarih/süre/konum, çizgi
  ve nokta (devam eden dolu), sağda kart; mobilde bilgiler kartın üstünde. Süre
  `lib/experience/duration.ts` (site saat dilimi), ana sayfa ve detay da aynısını kullanır;
  `duration` mesaj namespace'i. Başarı maddeleri için migration yok (kullanıcı kararı): kısa
  özette "- ", "* " veya "• " ile başlayan satırlar `ul/li` olur (`lib/text/blocks.ts`, HTML
  parse edilmez); admin formunda ipucu. Detay sayfası özeti gösterir, boş "Detaylar" kartı
  gizlenir. Seed: `seedTimelineSamples` (Atlas Yazılım devam eden + maddeli, Kuzey Mobil 12 ay)
  yalnızca CLI seed'inde, staging'de çalışmaz; integration testlerinin `seed()`'i değişmedi. PR #27
  merge; kullanıcı deneyimleri admin'den ekledi ve prod'da doğruladı (2026-11-28).
- **PR 9 (`feat/typography-spacing`):** kararlar (kullanıcı, 2026-11-28): oran 1.25, blog metni
  17 px / 1,75, README GitHub görünümünde kalır (yalnızca 16 px ve token'lara hizalandı), hero
  display 40 → 64 px. `app/globals.css` `@theme` token'ları: `text-display` (40→64, `clamp`),
  `text-h1` (32→48), `text-h2` (24→30), `text-h3` 20, `text-h4` 18, `text-lead` 18,
  `text-eyebrow` 12; her biri boyut + satır yüksekliği + harf aralığı + kalınlık. `text-base/sm/xs`
  satır yüksekliği 1,6 / 1,5 / 1,4 (global; admin'e etkisi en fazla 1–2 px). `cn()` bu token'ları
  boyut sayar (tailwind-merge yapılandırması; yoksa `text-lead` renk sanılıp siliniyordu).
  Ortak bileşenler: `components/layout/page-header.tsx` (`PageShell` 64/96 px dikey boşluk,
  `PageHeader` başlık bloğu, içerikten 48/64 px; `SectionHeading` h2, içerikten 24 px) ve
  `components/prose.tsx` (`.prose-site`: tema token'ları, prose-invert yok; başlık üstü ≈ 3× altı;
  `article` boyutu 17 px, en fazla `30em` ≈ 68 karakter: Geist'te `ch` ("0" genişliği) ortalama
  harften ~%50 geniş, 68ch ~99 karakter veriyordu). Ana sayfada bölümler arası 64 / 96 px (eskiden
  128); az öğeli bölümlerde ekran görüntüsünde boşluk sorunu görülmedi, 96 px kaldı. Yarım adımlar
  (2/6/10 px) ve `text-[10px]` public arayüzden kalktı; `components/layout/type-scale.test.ts`
  geri dönüşü engeller. Hakkımda'da kısa biyografide fotoğraf float'u sonraki bölüme taşıyordu
  (`flow-root`). Seed: `seedTypographySample` (uzun örnek yazı, yalnızca CLI seed'i). Ekran
  görüntüleri `docs/design-audit/typography/`. PR #28 merge; kullanıcı
  Preview'da blog, Hakkımda, ana sayfa ve README'yi kontrol etti (2026-11-28).
- **PR 10 (`feat/blog-reading`):** kararlar (kullanıcı, 2026-11-28): 1a paylaşım X + LinkedIn + link
  kopyala + mobilde yerel paylaşım, 2a önceki/sonraki tüm yazılarda tarih sırası, 3a içindekiler
  h2 + h3 ve en az 3 başlık, 4a boş ayar = öğe gizli (uydurma yedek yok). Başlık id'leri sayfa
  oluşurken eklenir (`lib/blog/toc.ts`, Türkçe harf katlamalı slug, tekrarlar `-2`; içerik ve
  şema değişmedi). İçindekiler 1280 px'ten itibaren yazı sütununun sağında yapışkan (okunan bölüm
  `aria-current`), altında katlanır `<details>`. İlerleme çubuğu header altında, yazı gövdesine
  göre (Tailwind v4 `scale-*` ayrı `scale` özelliği kullandığından satır içi `transform`).
  Önceki/sonraki `getAdjacentPosts` (`posts` cache tag'i). Paylaşım URL'si canonical +
  `utm_source=share`. Prose'daki `<pre>` klavye ile odaklanabilir (`tabindex="0"`). i18n: "Ekli
  dosyalar", "Devamını oku", yorum/beğeni yedekleri, iletişim etiketleri ve yer tutucuları, footer
  açıklama ve telif. Kaldırılan uydurma yedekler: Hakkımda biyografi, "Fotoğrafçılık" hobisi,
  konum, "5+ Yıl Deneyim", GitHub linki; iletişim e-posta/telefon/adres; footer e-postası; ana
  sayfa ad yedeği (ad yoksa unvan başlık olur). Hakkımda başlığında ayara yazılmış selam tekrar
  etmez. Koruyucu: `components/layout/hardcoded-text.test.ts`. Seed: `short-notes` (eski, iki
  başlık). Ekran görüntüleri `docs/design-audit/blog/`. PR #29 merge; kullanıcı admin
  ayarlarını doldurdu, prod'da blog, iletişim/Hakkımda ve /en sayfalarını kontrol etti (2026-11-28).
- **PR 11 (`feat/unsaved-changes`):** kararlar (kullanıcı, 2026-11-28): 1a geri düğmesi engellenmez
  (Activity form durumunu korur, E2E ile doğrulandı; form listeden uygulama içi açıldığında), 2a
  etiket panelinde başka etikete geçerken onay, 3a kaydet yanında "Kaydedilmemiş değişiklikler".
  `components/admin/unsaved-changes.tsx`: admin layout'unda sağlayıcı; belge düzeyinde (capture)
  aynı kökenli link tıklamaları onaya bağlanır (site header'ı dahil; yeni sekme, indirme, hash ve
  dış link hariç), `beforeunload` yenileme/kapatmada; formlar `useFormBaseline` (değer anlık
  görüntüsü, `lib/forms/dirty.ts`) ve `useUnsavedChanges` ile kaydolur; "İptal" `confirmLeave`,
  kayıttan sonra yönlendirme `leave`. Gizli (Activity) sayfanın efektleri çalışmadığından ayrılan
  form koruma yapmaz. Kapsam: blog, proje, deneyim, ayarlar, etiket paneli. Ortak `Button`
  `destructive` dark zemini `/10` (4,21 → ~5,4:1; admin silme düğmeleri de düzeldi). Yeni yazıda
  "güncellendi" yerine "eklendi" mesajı. Ekran görüntüleri `docs/design-audit/unsaved/`.

### Faz 9 (küçük PR'lar)

Kararlar (kullanıcı, 2026-11-29): 1a coverage unit + integration birleşik; `lib` ≥ %85, "genel" ≥ %70
`lib`, `components`, `app/actions` ve route handler'lar üzerinden (sayfa ve client UI dosyaları E2E
ile test edilir, dışarıda); 2b Lighthouse CI önce yalnızca rapor (değerler oturunca zorunlu hale
getirme ayrıca önerilecek); 3a Chromium tam paket, WebKit ve mobilde smoke + public + a11y kapısı;
4a `release-please` ve görsel regresyon yok; 5b admin'de yalnızca header ve metinler (liste tablo
düzeni sonraya). `'wasm-unsafe-eval'` yalnızca doküman sayfasında açılabilir. Sıra: 1 proje kartı ve
detayı, 2 doküman sayfası CSP, 3 public küçükler, 4 admin, 5 E2E kararlılığı, 6 tarayıcılar ve a11y
kapısı, 7 Lighthouse CI (rapor), 8 coverage, 9 repo güvenliği ve süreç. Faz 8'de birleşmiş 29 eski
uzak branch silindi (hepsi `main`'deydi).

- **PR 1 (`feat/project-cards`, bulgu 7 ve 8):** kapak seçimi `lib/data/project-covers.ts`'e taşındı
  (`withCovers`; ana sayfa ve proje listesi aynı); ortak `components/projects/project-cover.tsx`.
  Liste kartı: 16:9 kapak (admin görseli → README'nin ilk görseli → baş harfler + dil), kartın
  tamamı tek link (başlık linki karta yayılır), GitHub ve canlı site ikonları ayrı ve üstte,
  "Projeyi Görüntüle" kaldırıldı, sıfır yıldız gösterilmez. Detay: sıfır yıldız/fork gizli, tek
  dilli projede çubuk yerine tek satır (`LanguageBar`), link yoksa boş düğme satırı yok.
  Kullanılmayan `getFeaturedProjects` silindi. Ekran görüntüleri `docs/design-audit/projects/`. #33 merge;
  kullanıcı Preview'da kontrol etti (2026-11-29).
- **PR 2 (`feat/doc-page-csp`):** pdf.js WebAssembly'yi worker'da derliyor (ICC renk profili, JPEG
  2000, JBIG2) ve worker, CSP 3 gereği kendi script yanıtının politikasıyla çalışıyor; deneyle
  doğrulandı. Bu yüzden `'wasm-unsafe-eval'` yalnızca `/pdfjs/pdf.worker.min.mjs` yanıtında
  (`next.config.ts`'te sonraki `headers` girdisi aynı başlığı ezer); doküman sayfası dahil hiçbir
  sayfada yok (izin verilen kapsamdan dar). Görüntüleyici aynı sabiti kullanıyor (`PDF_WORKER_PATH`).
  E2E: ICC renk uzaylı test PDF'i (`e2e/helpers/icc-pdf.ts`) doküman sayfasında ve proje sayfasının
  Dokümanlar sekmesinde hatasız; negatif kontrol izni kaldırınca hatanın döndüğünü gösteriyor.
  GitHub proje tohumlayıcısı `e2e/helpers/github-project.ts`'e taşındı. #34 squash ile merge;
  worker'a özel kapsam onaylandı, Preview'da PDF uyarısız (2026-11-29).
- **PR 3 (`feat/public-polish`):** footer'a "Deneyimlerim"; başlığı tekrarlayan rozet 5 sayfadan
  kalktı (`PageHeader` yalnızca başlık / lead); Hakkımda başlığı "Hakkımda", alt satırda ad · unvan
  (ana sayfa hero'su tekrarlanmıyor); yetenek çiplerindeki sayı (yeteneğe ve altındakilere bağlı farklı
  yayımlanmış içeriklerin toplamı) ekran okuyucuda ve ipucunda "3 içerikte kullanıldı: 1 proje, 2
  deneyim"; 4 yazıdan azsa "En çok okunanlar" sekmesi yok (`MOST_READ_MIN_POSTS`); ortak
  `components/layout/empty-state.tsx` (blog ve deneyim etiket filtresi, proje araması, yetenek
  araması, içeriksiz yetenek sayfası; çıkış yolu linkiyle). Kullanılmayan `getFeaturedPosts` ve
  `projects.filters.empty` silindi. Ekran görüntüleri `docs/design-audit/public/`. #35
  merge (2026-11-29).
- **PR 4 (`feat/admin-polish`, #36, karar 5b):** admin sayfalarında site header'ı sadeleşti: site
  menüsü ve telefon menüsü yerine "Siteye dön" (telefonda yalnızca ikon; ad ekran okuyucuda);
  logo, dil, tema ve hesap menüsü kalır (`isAdminPath`, URL'yi okuyan kısım kendi Suspense
  sınırında). TR'de "Dashboard" → "Genel bakış". Admin'deki sabit metinler mesajlara (silme
  toast'ları, zorunlu alan uyarısı, "URL slug", canlı site etiketi, "Ekle" yedekleri); dile bağlı
  alan örnekleri `admin.examples` altında (TR alanına Türkçe, EN alanına İngilizce örnek; iki
  dosyada aynı); kişisel/uydurma örnekler genel ifadelere çevrildi. Profil sayfalarındaki ölü
  Türkçe yedekler silindi (anahtarlar iki dilde vardı). `hardcoded-text` koruyucusu admin, giriş ve
  profil sayfalarını, toast mesajlarını ve `t(...) || "..."` yedeklerini de tarıyor; biçim
  örnekleri ve "GitHub URL" gibi marka etiketleri serbest. Liste tablo düzeni sonraya. Ekran
  görüntüleri `docs/design-audit/admin/`.
- **PR 5 (`feat/e2e-stability`):** Playwright projeleri: `setup` (E2E admin'i bir kez gerçek giriş
  formuyla girer, oturumu `e2e/.auth/admin.json`'a yazar; git'e girmez), `admin` (admin oturumu
  kullanan 10 spec, en fazla 3 worker, `setup`'a bağlı) ve `chromium` (geri kalanı, bağımlılık
  yok; Preview çalıştırması `setup`'ı hiç tetiklemez). Admin testleri formu doldurmak yerine
  `test.use({ storageState: ADMIN_STATE })` ile açılır (`e2e/helpers/admin-session.ts`); karışık
  dosyalarda yalnızca admin testleri bir `describe` içinde. Hiçbir test admin'den çıkış yapmaz;
  paylaşılan oturum tüm çalıştırma boyunca geçerli. Yerelde varsayılan worker `50%`. Sabit
  beklemeler: analitikte DNT ve admin negatif kontrolleri 1,5 sn yerine beacon'ın 204 yanıtını
  bekliyor (sunucu yazmayı planlamadan döndüğü için yanıt gelince sonuç kesin); kalan iki
  bekleme kasıtlı süre (sayfada kalma süresi, Preview'da önbellek süresinin dolması). Tam paralel
  çalıştırmada bulunan kararsızlıklar: etiket editörü kayıttan hemen sonra eski veriyle
  açılabiliyordu ve bir sonraki kayıt eski değeri geri yazabilirdi (gerçek hata; editör `key`'i
  artık düzenlenen alanların özeti); akışla gelen sayfada ölçüm yapan tipografi testleri
  `expect.poll` ile; admin testindeki anonim ziyaretçi bağlamı `test.use` oturumunu miras
  alıyordu (açık boş `storageState`). Sonuç: yerelde 7 worker ile art arda 3 çalıştırma, 2 ve 14
  worker ile birer çalıştırma, hepsi 131/131 (1 atlanan), yeniden deneme kapalı. #37 merge
  (2026-11-30); CI'da bulunan hidrasyon ve akış yarışları da `toPass`/`expect.poll` ile giderildi.
- **PR 6 (`feat/browsers-a11y-gate`, karar 3a):** erişilebilirlik kapısı `e2e/helpers/a11y.ts`:
  WCAG 2.0/2.1/2.2 A/AA ihlali testi düşürür, best-practice yalnızca rapora (annotation). axe'in
  `target-size` kuralı (WCAG 2.5.8) axe-core'da varsayılan kapalı; kapıda açık ve çalıştığı
  doğrulanıyor (bilerek eklenen 10 px bitişik düğmeleri yakaladığı denendi). `e2e/a11y-gate.spec.ts`:
  13 public + 3 hesap sayfası × TR/EN × açık/koyu × 375/1440 px; `e2e/admin-a11y.spec.ts`: 16 admin
  sayfası, açık/koyu masaüstü ve açık telefon. İlk çalıştırmada ihlal çıkmadı. Ek Playwright
  projeleri: `webkit` (Desktop Safari), `mobile-chrome` (Pixel 7), `mobile-safari` (iPhone 14);
  yalnızca smoke ve kapı. WebKit projeleri CI'da (Ubuntu, `playwright install chromium webkit`)
  her zaman, yerelde yalnızca `E2E_WEBKIT=1` ile: Playwright 1.65'in WebKit'i macOS 26.0.1'de
  açılırken segfault veriyor (yeniden kurulum düzeltmedi). Hidrasyondan önce yapılan tıklamalar
  gerçek kullanıcıda da kayboluyor (JS geciktirilerek ölçüldü: "Linki kopyala"); çözüm önerisi
  kullanıcıya sunuldu. #38 merge (2026-11-30); CI'da WebKit `upgrade-insecure-requests` yönergesini
  `localhost`'a da uyguladığı için E2E sitesi Safari'de script ve stilsiz açılıyordu: `http://` adreste
  yönerge artık gönderilmiyor.
- **Ara PR (`fix/hydration-ready`, kullanıcı kararı (a)):** `lib/react/use-hydrated.ts`
  (`useSyncExternalStore`: sunucu HTML'inde ve hidrasyon sırasında `false`) ve
  `components/ready-fieldset.tsx` (hazır olana kadar `disabled` + `aria-busy`; varsayılan
  `display: contents`, `space-y-*` kullanan formlar sınıfı fieldset'e verir). "Linki kopyala"
  hazır olana kadar devre dışı ("Paylaş…" zaten yalnızca tarayıcıda çiziliyor). Kapsam, ölçümle
  bulunan risk nedeniyle kullanıcı listesinden geniş: tüm `onSubmit` formları (iletişim, giriş,
  kayıt, şifre, e-posta bekleme, yorum, profil, admin blog/proje/deneyim) ve Ayarlar. JS'siz
  gönderimde iletişim formu ad/e-posta/mesajı adres çubuğuna yazıyordu (profil şifre formu da
  yazardı); `docs/security-review.md`. Etiket editörü yalnızca tıklamayla açıldığı için
  sarılmadı. Testlerdeki hidrasyon `toPass` geçici çözümleri kaldırıldı (akış yarışları için olanlar
  kaldı). axe denetimleri formların hazır olmasını ve süren CSS geçişlerinin bitmesini bekliyor
  (`e2e/helpers/ready.ts`); testler `reducedMotion: "reduce"` ile çalışıyor (site giriş
  animasyonlarını kapatır; yarıda kalan saydamlık yanlış kontrast hatası veriyordu).
- **PR 7 (`chore/lighthouse-report`, karar 2b):** `@lhci/cli` 0.16.1 (dev bağımlılığı; `npm audit`
  `main` ile aynı, yeni bulgu yok). `lighthouserc.cjs`: 5 sayfa (ana sayfa, Hakkımda, projeler,
  proje detayı, blog yazısı), mobil, 3 ölçüm, medyan; bütçeler (Performance 90, diğerleri 95, LCP
  2,5 sn, CLS 0,1) yalnızca uyarı. `npm run lighthouse` (`scripts/lighthouse.ts`): E2E build'ini
  yerel Supabase ile başlatır, ölçer, `.lighthouseci/summary.md` ve CI iş özetine tablo yazar;
  sonuçlar dışarı gönderilmez (filesystem), CI'da artifact. CI'da E2E job'ının sonunda
  `continue-on-error` adım: zorunlu kontrolü düşürmez. İlk yerel ölçüm: Performance ve
  Accessibility 100, Best Practices 96, SEO 66 (yalnızca `is-crawlable`: prod olmayan build'de
  robots taramayı engelliyor; prod'da geçer), LCP 1,2 sn, CLS 0. **Lighthouse'un bulduğu hata:**
  `/favicon.ico`, `/llms.txt` ve nokta içeren her yol proxy'yi atlayıp `[locale]`'e "dil" olarak
  düşüyor, `stripGreeting` içindeki `toLocaleLowerCase` geçersiz dil koduyla `RangeError` verip 500
  dönüyordu (prod'da da: `www.demircucu.com/favicon.ico` → 500, her tarayıcı ziyaretinde).
  `seoContext` artık bilinmeyen dilde `notFound()` (404); smoke testli. Ayrıca ana sayfa ızgara
  testi akış yarışına karşı tek geçişte ölçüyor. CI'daki ilk iki çalıştırma: Accessibility
  100, Best Practices 96, SEO 66 (aynı neden); performans gürültülü (aynı sayfanın üç ölçümünde LCP
  1,2–4,3 sn, bir çalıştırmada blog CLS 0,253, sonrakinde 0). Ölçümden önce her sayfa iki kez
  istenerek sunucu önbelleği ısıtılıyor; `upload-artifact` gizli `.lighthouseci/` klasörünü
  `include-hidden-files: true` ile yüklüyor. Isınmadan sonra dört sayfa 99–100; **blog yazısı
  tutarlı biçimde CLS ~0,245 ve LCP ~4 sn** (CI'da üç çalıştırmanın ikisinde). Lighthouse nedeni
  "Web font loaded" (`#post-content`): Next'in Geist yedeği `Arial` ölçülerine göre ayarlanıyor;
  Ubuntu'da Arial yok, yedek başka fonta düşüyor ve Geist gelince uzun makale yeniden diziliyor
  (Mac'te Arial olduğu için fontlar geciktirilse de yerelde 0,002). Arial'sız Android/Linux
  cihazlarda gerçek kullanıcıda da olabilir. Font görüntüleme bir tasarım kararı olduğundan
  kullanıcı seçenek 1'i seçti: Geist Sans ve Mono `display: "optional"` (font ilk ~100 ms'de
  hazır değilse o görüntülemede sistem fontu kalır, kayma olmaz). Zorunlu yapma önerisi birkaç CI
  ölçümünden sonra. Hidrasyon öncesi GET sızıntısı için prod salt okunur kontrol: `PageView`,
  `OutboundClick`, `DailyStat` metin sütunlarında query string veya form alanı içeren kayıt 0
  (`docs/security-review.md`); analitik yalnızca query'siz yolu ve host'ları saklıyor.
- **PR 8 (`test/coverage-targets`, karar 1a):** `npm run test:coverage` artık unit + integration
  birleşik. Kapsam `lib/**`, `components/**` ("use client" olanlar hariç; config yüklenirken
  yönergeden bulunuyor), `app/actions/**` ve tüm route handler'lar; sayfalar, layout'lar ve
  client UI E2E'de. Ölçüm (öncesi, aynı kapsam): `lib` satır %89,3, genel %83,3; hedefler zaten
  aşılıyordu. Testi olmayan route handler'lara davranış testleri: GitHub webhook (imza, boyut,
  sahip, `after`), cron (secret), yükleme imzası ve tamamlama (CSRF, admin, tür/boyut, `incoming/`
  dışı yol, geçici nesnenin her durumda silinmesi), auth callback (site dışına yönlendirme yok),
  analitik CSV (admin, `no-store`, CSV kaçışı). Sonrası: `lib` satır %89,4, genel satır %86,7,
  statement %85,4, branch %79,6, function %83,9. Eşikler hedeflerin üstünde ratchet (`lib/**` ayrı
  glob). CI'da coverage veritabanı olan "Integration tests" job'ında (iş özeti + `coverage`
  artifact); "Unit tests" yalnızca unit. Kalan büyük boşluklar: `app/actions/github.ts` (63 satır)
  ve `app/actions/auth.ts` (62 satır, Supabase auth çağrıları). Belge: `docs/testing.md`.
- **PR 9 (`chore/repo-security`):** `codeql.yml` (javascript-typescript ve actions,
  `security-extended`, PR + `main` + haftalık), `security.yml` (PR'da dependency review, high ve
  üstü; PR ve `main`'de gitleaks v8.28.0 docker imajı, tüm geçmiş, redakte), `dependabot.yml` (npm
  ve github-actions, haftalık pazartesi, minor/patch gruplu, major ayrı, 7 gün cooldown),
  `CODEOWNERS`, PR şablonu, issue şablonları (hata, öneri; boş issue kapalı; güvenlik bildirimi
  gizli kanala). `.claude/` `.gitignore` ve `.prettierignore`'da. Geçmiş taraması: 197 commit,
  sızıntı yok. `npm audit`: aynı 3 advisory (9 kayıt), yeni yok. `docs/branch-protection.md`:
  ruleset API'den okunarak belgelendi; kullanıcının açacakları: CodeQL ilk `main` analizinden
  sonra "Require code scanning results", yeni kontrolleri zorunlu yapmak, Dependabot uyarıları ve
  güvenlik güncellemeleri, private vulnerability reporting.

#### Faz 9 kapanışı (2026-11-30)

Dokuz PR ve bir ara PR, hepsi merge: #33 proje kartı ve detayı, #34 doküman sayfası CSP, #35 public
küçükler, #36 admin, #37 E2E kararlılığı, #38 tarayıcılar ve a11y kapısı, #39 hidrasyon (ara PR),
#40 Lighthouse (rapor), #41 coverage, #42 repo güvenliği.

- **Kalite kapıları (zorunlu, `docs/branch-protection.md`):** lint/format/typecheck/şema, unit,
  integration + birleşik coverage (`lib` satır %89,4, genel %86,7; ratchet), build, Supabase + E2E
  (Chromium tam paket; WebKit, mobil Chrome ve Safari'de smoke + a11y kapısı; WCAG 2.2 AA ve
  dokunma hedefi), Vercel, dependency review, gitleaks; CodeQL "Require code scanning results"
  (Errors, High or higher). Ruleset ve güvenlik ayarları API'den tekrar okundu.
- **Yolda bulunan gerçek hatalar:** hidrasyon öncesi formların GET ile alanları adres çubuğuna
  yazması (#39; prod analitiğinde iz yok); nokta içeren yollarda 500, `/favicon.ico` dahil (#40);
  blog yazısında font kaynaklı CLS ~0,25 (#40, `display: "optional"`); WebKit'te `localhost`'ta
  `upgrade-insecure-requests` (#38).
- **Lighthouse:** `main`'de 2 ölçüm (#41, #42 merge): beş sayfa Performance 98–100, Accessibility
  100, Best Practices 96, SEO 66 (yalnızca prod olmayan build'deki `is-crawlable`), LCP ~1,2 sn,
  CLS ≤ 0,001. Zorunlu yapma önerisi ~10 `main` ölçümü birikince ayrıca sunulacak.
- **CodeQL'in `main`'deki ilk analizi: 10 açık "high" uyarı**, hepsi Faz 9 öncesi kod (PR'da
  yalnızca yeni uyarılar gösterildiği için #42'de görünmedi; kural yalnızca yeni uyarıları
  engeller). İnceleme (salt okunur): `js/redos` `vitest.config.mts` (#41'in `"use client"` regex'i,
  yalnızca repo dosyaları; düzeltilecek) ve `js/file-system-race` `scripts/lighthouse.ts`
  (`existsSync` + `appendFileSync`; düzeltilecek); 5 × `js/incomplete-multi-character-sanitization`
  (`lib/blog/toc.ts`, `lib/projects/readme.ts`, `lib/home/hero.ts`, `lib/media/image.ts`, deneyim
  detayı): etiket silme yalnızca metin çıkarmak, boşluk kontrolü ve SVG koklaması için, sonuç HTML
  olarak basılmıyor (React kaçışlı ya da boolean); 1 × `js/xss-through-dom`
  (`readme-view.tsx`, Mermaid SVG'si `securityLevel: "strict"` + DOMPurify ile temizlenmiş); 2 ×
  `js/user-controlled-bypass` (auth callback'te `token_hash`/`code` dalı; doğrulamayı Supabase
  yapıyor, testli). Öneri: küçük bir PR'da gerçek olanları düzelt, kalanları gerekçeyle "False positive" olarak kapat (kullanıcı onayıyla).
- **Dependabot ilk turu (#43–#49, açık):** #43 `minimatch` + `shadcn` (güvenlik güncellemesi), #44
  actions, #45 üretim grubu (16 paket; CI'da 2 kırmızı), #46 geliştirme grubu, #47 `@types/node`
  26 (çalışma zamanı Node 24; major'ı yok sayılmalı), #48 `@vitejs/plugin-react` 6, #49 ESLint 10
  (major'lar; `eslint-config-next` uyumu kontrol edilmeli). Merge kararı kullanıcıda; inceleme
  ayrı iş.
- **Açık kalanlar:** admin liste tablo düzeni (5b); `app/api/track/route.ts` 2026-12-27'den sonra
  silinecek; `app/actions/github.ts` ve `app/actions/auth.ts` coverage boşlukları; `pdf-csp` ve
  `admin-media` aşırı paralellikte zaman aşımı (izleniyor).

#### Faz 10

Kararlar (kullanıcı, 2026-11-30): 1a kod MIT, içerik (yazılar, görseller, CV) tüm hakları saklı;
2a paket adı `demircucu-web`, `private: true`; 3a README İngilizce; 4a ekran görüntüleri canlı
siteden, yalnızca public sayfalar, kullanıcı içeriği tamamladığını söyleyince; 5 CodeQL'in 8
yanlış alarmı gerekçeyle kapatılır. Dependabot PR'ları kullanıcı merge eder; her biri için öneri
sunulur. Sıra: PR 0 Faz 9 temizliği, PR 1 `docs/architecture.md`, PR 2 README (+ ekran
görüntüleri), PR 3 LICENSE / SECURITY / CONTRIBUTING / CHANGELOG / `.env.example`, PR 4 son rapor.

- **PR 0 (`chore/phase-9-cleanup`):** CodeQL #1 (ReDoS, `vitest.config.mts`) ve #8 (dosya yarışı,
  `scripts/lighthouse.ts`) düzeltildi; 8 yanlış alarm gerekçeyle kapatıldı
  (`docs/security-review.md` → "CodeQL triage"). `dependabot.yml`: `@types/node` major'ları yok
  sayılıyor (çalışma zamanı Node 24). Dependabot PR'larının iki ortak kırmızısı giderildi:
  coverage, `lib/rate-limit` `prune()`'unun %1 olasılıkla çalışmasına bağlıydı (ratchet şanslı bir
  ölçüme oturmuştu; prune artık testte zorla çalıştırılıyor); Shiki'nin yeni sürümü WASM'ı
  `Blob.stream()` ile yüklüyor, jsdom'da yok: README render testi Node ortamında.
- **minimatch (#52):** Dependabot'un #43'ü #51'in yapılandırma değişikliğiyle güncellenemez oldu;
  kullanıcı kapatınca Dependabot o sürümü yok saydı. `shadcn` 4.23.1 elle yükseltildi (minimatch
  11.0.10); ESLint major'ları yok sayılıyor. Kural: Dependabot PR'ı kapatılmadan önce yok sayma
  etkisi kullanıcıya söylenir, yerine `@dependabot recreate` önerilir.
- **Admin menü düğmesi (`fix/admin-menu-ready`):** `main`'de (#44 sonrası) `admin-mobile` testi bir
  kez düştü: hidrasyondan önceki dokunuş kayboluyor. Düğme hazır olana kadar devre dışı (admin
  formları gibi), E2E testli; axe ölçümü düğme etkinleşip geçişi bitince. Public başlıktaki mobil
  menü, kullanıcı menüsü ve tema düğmesi de aynı türden; görsel etkisi nedeniyle kullanıcıya
  soruldu. #53 merge.
- **Başlık düğmeleri (`fix/public-triggers-ready`, karar (b)):** tema, dil değiştirme, mobil menü
  ve kullanıcı menüsü hidrasyona kadar devre dışı ama soluk görünmüyor
  (`KEEP_LOOK_WHILE_LOADING` = `disabled:opacity-100`, `lib/react/use-hydrated.ts`); her
  sayfa açılışında başlık titremez. E2E: scriptler geciktirildiğinde devre dışı, opaklık 1, sonra
  etkin ve menü açılıyor.
- **PR 1 (`docs/architecture.md`, #55 merge):** genel bakış (sistem diyagramı, teknoloji tablosu), dizin
  yapısı, veri modeli (ER diyagramı, model grupları, RLS ve bağlantı havuzu), render ve önbellek
  (PPR, `use cache` etiketleri), kimlik doğrulama ve yetki, GitHub senkronu, medya yükleme, analitik
  ve teslim akışı; 7 Mermaid diyagramı kurulu `mermaid` ile ayrıştırılarak doğrulandı. Ayrıntılar
  konu belgelerine bağlantılı.
- **Dependabot ikinci turu (`chore/deps-ignore-uuid`):** #56 `ua-parser-js` 2.x AGPL-3.0 (1.x MIT;
  MIT kodla uyumsuz, ayrıca "Mac OS" → "macOS" analitik satırlarını böler) ve #57 TypeScript 7
  (`typescript-eslint` < 6.1 destekliyor) için major `ignore` kuralı; #58 `@types/uuid` boş bir
  stub, `uuid` kodda kullanılmıyor: ikisi de kaldırıldı. Merge sonrası Dependabot üçünü kendisi
  kapatır (kapatma düğmesinin sürüm yok sayma etkisi yok). #59 merge; #56–#58 Dependabot
  tarafından kapatıldı. #60: iki E2E zamanlama yarışı (ana sayfa axe, beforeunload).
- **PR 3 (`docs/repo-files`):** `LICENSE` saf MIT metni (kullanıcı kararı (b): GitHub lisansı
  tanısın); içeriğin kapsam dışı olduğu not `NOTICE`'ta ve README "License" bölümünde (yazılar,
  görseller, CV, ekran görüntüleri tüm hakları saklı), `package.json` `license: MIT`,
  `SECURITY.md` (GitHub private reporting, kapsam, yapılmaması gerekenler), `CONTRIBUTING.md`
  (kurallar, commit ve PR akışı, push öncesi komutlar), `CHANGELOG.md` (Keep a Changelog, faz
  bazında, PR numaralı). `.env.example`: test ve otomasyon değişkenleri eklendi; bulunan
  tutarsızlık: `playwright.config.ts` `SUPABASE_TEST_URL` okuyordu, yardımcılar
  `SUPABASE_TEST_API_URL`; tek ada indirildi. README (#61) bu PR'dan sonra merge edilecek;
  ekran görüntüsü kararları (2026-12-04): `/en`, proje `aegis-dispatch`, ek olarak 375 px ana
  sayfa (koyu); blog yazısı ve çekim zamanı kullanıcı söyleyince.
- **PR 2 (`docs/readme`, #61):** İngilizce README (karar 3a, emojisiz): tanım, canlı site,
  rozetler (CI, CodeQL, lisans, Node), ekran görüntüleri, özellikler, mimari diyagramı, teknoloji
  tablosu, dizin yapısı, kurulum (yerel Supabase + test veritabanı, seed, `media` bucket'ı, yerel
  admin), env tablosu, komutlar, GitHub senkronu, etiketler, analitik ve gizlilik, testler, CI/CD,
  güvenlik, katkı, lisans (kod MIT, içerik `NOTICE`). Ekran görüntüleri (2026-12-04, canlı site,
  `/en`, DNT ve GPC ile, analitiğe istek gitmedi): ana sayfa açık, koyu ve 375 px koyu;
  AegisDispatch proje sayfası açık; `what-is-machine-learning` yazısı koyu. İlk çekimde görülen
  içerik eksikleri (proje başlığı repo adıydı, proje logosu ve öne çıkan kapaklar yoktu)
  kullanıcı tarafından admin'de düzeltildi, sonra yeniden çekildi. #62 merge; GitHub lisansı MIT
  olarak tanıyor.

- **CI hızlandırma (`ci/e2e-timing`, kullanıcı onayı 2026-12-04):** ölçüm: E2E job'ı ~13,4 dk
  (E2E ~7 dk, Lighthouse ~3,2 dk, kurulum ~3 dk); E2E'nin %46'sı WebKit ve telefon projeleri.
  Uygulanan: E2E iki paralel parça (3 worker), parçaları birleştiren zorunlu kontrol aynı adla
  (ruleset değişmedi); PR kapsamı Chromium + admin (admin a11y yalnızca açık 1440 px); WebKit,
  telefonlar ve tam a11y matrisi `main`, gece (02:00 UTC), `full-e2e` etiketi ve riskli dosyalarda
  (kullanıcı listesi + E2E kurulumunun kendisi); yalnızca belge değişen PR'larda E2E atlanır;
  Lighthouse yalnızca `main` ve gece, ayrı job; `.next/cache` ve Playwright tarayıcı önbelleği;
  `main`/gece tam matris hatasında tek `e2e-main` issue'su (sonrakiler yorum, geçince kapanır);
  `main` ve gece çalışmaları artık birbirini iptal etmiyor. Proje bazında süre tablosu iş
  özetinde (`scripts/e2e-timing.ts`). Belge: `docs/testing.md` → "CI E2E scope".
- **#63 merge (CI hızlandırma).** PR kapsamında zorunlu E2E kontrolü ~13,4 dk → ~4,6 dk; tam kapsam
  ~7,5 dk. Tam kapsamda runner'ın Ubuntu aynası iki kez 91 kB/s'ye düştü: WebKit apt paketleri
  önbellekte, 10 dk'yı aşan kurulum `archive.ubuntu.com` ile bir kez yeniden deneniyor.
- **PR 4 (`docs/final-report.md`):** fazların özeti, tamamlanma tanımı kontrolü, manuel adımlar,
  gelecek işler. Canlı tarama (2026-12-04): sitemap'teki 145 sayfa (iki dil) hatasız. Bulunanlar:
  yayında bir "Test" yazısı (`/tr/blog/Test`); `E2E_ADMIN_EMAIL` / `E2E_ADMIN_PASSWORD` secret'ları
  tanımlı değil (Preview admin E2E'si kendini atlıyor). Eskimiş satırlar düzeltildi: sapma
  tablosunda React ve coverage, `security-review.md`'de S1 ve bucket için "production pending" ve
  var olmayan "Owner actions" bölümüne bağlantı.

## 3. Dokümandan sapmalar (onaylandı veya bu fazda raporlandı)

| Sapma                                                                   | Gerekçe                                                                                |
| ----------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| React 19.3 yerine 19.2.9 (Faz 1–9)                                      | 19.2.x o zamanın kararlı patch'i; #45 ile 19.3.1'e çıkıldı (2026-11-30), sapma kapandı |
| `prisma format --check` yerine `prisma format` + `git diff --exit-code` | Prisma 7'de `--check` bayrağı yok                                                      |
| Coverage hedefleri yerine ratchet (Faz 1–8)                             | Faz 9'da (#41) hedefler zorunlu oldu; ratchet hedeflerin üstünde, sapma kapandı        |
| Hardcoded UI metinleri dokunulan fazda i18n'e taşınıyor                 | Faz 8'de lint kuralı veya script                                                       |
| `npm audit` bulguları kabul edildi                                      | Sadece dev/build zamanı; `docs/security-review.md`                                     |
| Vercel bölgesi `icn1` (kalıcı)                                          | Production DB Seul'de kalıyor; Frankfurt taşıması iptal                                |
| CSP nonce'suz (`'unsafe-inline'` script), SRI kısmi                     | PPR ile nonce mümkün değil; Next 16.4.6 SRI bazı chunk'larda `integrity` eklemiyor     |
| Upload limiti 5 MB yerine görsel 10 MB, PDF 25 MB (Faz 6)               | İmzalı doğrudan upload; limitler onaylı mirror limitleriyle aynı                       |
| Bilinmeyen slug'da ilk istek soft 404 (200 + noindex)                   | Partial Prefetching'in fallback shell'i; kullanıcı kabul etti, testli                  |
| `aliases String[]` yerine `TagAlias` tablosu                            | Alias benzersizliği DB'de garanti                                                      |
| `githubRepoId` `BigInt`                                                 | GitHub repo id'leri int32 sınırına yaklaşıyor                                          |
| Engagement ayrı tablo değil, `PageView` alanları                        | Tek satır, daha basit sorgu                                                            |
| `SkillCategory` yok; kategoriler `parentId` kök düğümleri               | Tek ağaç; etiket sayısı az                                                             |
| `UnmappedTopic` kuyruğu yerine otomatik etiket                          | Kullanıcı kararı (Faz 4); düzeltme admin araçlarıyla                                   |
| Admin ağaçta sürükle-bırak yok                                          | Üst etiket seçimi + yukarı/aşağı; yeni bağımlılık gerekmez                             |
| PAT yerine GitHub App (PAT yedek)                                       | Yeni repo anında gelir; kullanıcı kararı                                               |
| `revalidateTag("skills")` yerine `tags`                                 | Faz 4'te etiket cache tag'i `tags` olarak adlandırıldı                                 |
| SVG mirror'da PNG'ye çevriliyor                                         | Public bucket'tan SVG servis etmek script riski taşır                                  |
| README'deki tek başına `user-attachments` URL'i link olarak kalıyor     | GitHub bunu video gömmesi olarak gösterir; video oynatıcı yok                          |
| WebP/AVIF varyantı saklanmıyor                                          | `next/image` optimizer istek başına üretir ve önbelleğe alır; tek orijinal yeter       |
| En uzun kenar 2560 yerine 2400 px                                       | Mirror ile aynı sabit (`MAX_IMAGE_EDGE`)                                               |
| `LazyMotion`/`m` yerine framer-motion tamamen kaldırıldı                | Kullanım yalnızca giriş animasyonuydu; CSS ile JS'siz                                  |
| Kaydırmaya bağlı animasyon Firefox'ta yok                               | Scroll-driven animations desteklenmiyorsa içerik doğrudan görünür                      |
| `@next/bundle-analyzer` yerine Lighthouse script baytları               | Turbopack'te analizör `next analyze`; yeni bağımlılık gerekmedi                        |
| `priority` yerine `preload`                                             | Next 16'da `priority` deprecated                                                       |
| `ua-parser-js` 2.x yerine 1.x (Faz 7)                                   | 2.x AGPL-3.0 lisanslı; 1.x MIT                                                         |
| `PageView.isBot` yok; botlar hiç yazılmıyor                             | Bot trafiği istenmiyor; Faz 3 şeması bu alanı içermiyor                                |
| Gün sınırları UTC                                                       | Günlük tuz ve cron UTC; dashboard'da belirtiliyor                                      |
| Çok günlü tekil ziyaretçi = günlük tekillerin toplamı                   | Ziyaretçi kodu her gün değişiyor (gizlilik); arayüzde "yaklaşık"                       |
| `viewCount` sıfırlanmıyor, günlük artıyor                               | Analitik öncesi sayaçlar korunuyor                                                     |

## 4. Ortamlar

Secret değerleri bu dosyada **yok**. Sadece konumları:

| Ortam      | DB / Supabase                                                                                                             | Env dosyası / yeri                                  | Not                                                                                   |
| ---------- | ------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Yerel      | Docker Postgres `localhost:54329`; yerel Supabase API 54321, DB 54322, Studio 54323, Mailpit 54324                        | `.env.local` (mode 600)                             | Supabase'te e-posta doğrulaması açık, parola min 10, şablonlar `supabase/templates/`  |
| Staging    | Supabase `eu-west-1`; DATABASE_URL transaction pooler 6543, DIRECT_URL 5432                                               | `.env.staging.local` (mode 600); Vercel Preview env | 6 migration uygulandı, kilit doğrulandı, `media` bucket oluşturuldu, `sb_secret_` key |
| Production | Supabase `ap-northeast-2` (Seul); DATABASE_URL transaction pooler 6543, DIRECT_URL session pooler 5432 (sadece migration) | `.env.prod.local`; Vercel Production env            | 6 migration uygulandı, kilit doğrulandı; Data API kapalı; legacy JWT anahtarları      |

Kurallar:

- `.env.prod.local` / `.env.staging.local` Next.js ve Prisma tarafından otomatik okunmaz; içerikleri
  hiçbir çıktıya yazılmaz. Kullanım: subshell içinde `set -a; . ./.env.prod.local; set +a`.
- Staging'e migration: `DB_TARGET=staging npm run db:migrate:staging` (yerel) veya
  `staging-migrate.yml` (CI).
- Staging'e merge'de `staging-migrate.yml` otomatik çalışır (PR #3 merge'ünde yeşil, bekleyen yok).

## 5. Koruma script'leri

- `scripts/assert-local-db.ts`: `db:migrate`, `db:seed`, `db:reset` sadece yerel DB'de.
- `scripts/migrate-staging.ts` + `scripts/lib/staging-target.ts`: `DB_TARGET=staging` şart, tüm DB
  değişkenleri staging ref'ine ait olmalı (ref `.env.staging.local`'dan veya `STAGING_SUPABASE_REF`
  secret'ından), production her durumda reddedilir.
- `lib/env/preview-guard.ts`: Preview'da production ref'i (yalnızca SHA-256 özeti repoda) build'i
  ve sunucuyu durdurur. Production projesi değişirse yeni ref'in özeti eklenmeli.
- `scripts/verify-db-lockdown.ts`: her ortamda salt-okunur RLS / grant / trigger raporu.
- `scripts/e2e-build.ts`, `scripts/e2e-prepare.ts`: sadece yerel Supabase.

## 6. Production migration'ları ve yedek

| Migration                                          | Uygulama                                                          | Tarih      |
| -------------------------------------------------- | ----------------------------------------------------------------- | ---------- |
| `0_init`                                           | `migrate resolve --applied` (baseline, şema değişmedi)            | 2026-11-24 |
| `20261124004754_comment_moderation_and_rate_limit` | `migrate deploy` (onaylı), `verify-db-lockdown` hepsi ok          | 2026-11-24 |
| `20261124004800_rls_lockdown`                      | `migrate deploy` (onaylı), `verify-db-lockdown` hepsi ok          | 2026-11-24 |
| `20261124004900_auth_profile_sync`                 | `migrate deploy` (onaylı), `verify-db-lockdown` hepsi ok          | 2026-11-24 |
| `20261124120000_phase3_expand`                     | `migrate deploy` (onaylı), lockdown ok, drift yok                 | 2026-11-24 |
| `20261125090000_phase3_contract`                   | `migrate deploy` (onaylı, kod deploy'dan sonra), ok               | 2026-11-24 |
| `20261126090000_phase5_github`                     | `migrate deploy` (onaylı, merge'den önce), lockdown ok, drift yok |
| `20261127090000_phase8_cv_location`                | `migrate deploy` (onaylı, merge'den önce), lockdown ok, diff boş  |
| `20261128090000_phase8_home`                       | `migrate deploy` (onaylı, merge'den önce), lockdown ok, diff boş  | 2026-11-24 |

- **Faz 8 ana sayfa yedeği:** `~/backups/demircucu/backup-2026-11-26-pre-phase8-home.dump` (592 KB,
  mode 600, stderr boş; public 26, auth 27, storage 10 tablo verisi). Prod'da Tag 83 (görünür skill
  70), SiteSettings 1. Staging dry-run (transaction + ROLLBACK), sonra uygulama; prod deploy.
- **Faz 8 yedeği:** `~/backups/demircucu/backup-2026-11-26-pre-phase8.dump` (migration'dan hemen
  önce, 591 KB, mode 600; pg_dump stderr boş; `pg_restore --list`: public 26, auth 27, storage 10
  tablo verisi). Prod'da Experience 1, SiteSettings 1, MediaFile 22 satır. Staging'de transaction +
  ROLLBACK dry-run, sonra `db:migrate:staging` ve lockdown ok; prod'da `migrate deploy`, `migrate
status` güncel, `migrate diff` boş, lockdown ok, canlı sayfalar 200.
- **Faz 5 yedeği:** `~/backups/demircucu/backup-2026-11-24-pre-phase5.dump` (migration'dan hemen önce,
  476 KB, mode 600; public 26, auth 27, storage 10 tablo verisi). Sonuç: `UnmappedTopic` yok,
  `GithubSyncSettings` 1 satır (RLS açık), canlı sayfalar 200. `media` bucket limiti staging ve
  prod'da 25 MB (prod'da 9 nesne, hepsi politikaya uygun).
- **Faz 4 etiket taşıması yedeği:** `~/backups/demircucu/backup-2026-11-24-pre-phase4-tags.dump`
  (474 KB, mode 600; public 26, auth 27, storage 10 tablo verisi). `migrate-tags --apply` sonrası
  33 etiket (ayrıntı Faz 4 bölümünde).
- **Daraltma yedeği:** `~/backups/demircucu/backup-2026-11-24-pre-contract.dump` (daraltmadan hemen
  önce, 483 KB, mode 600; public 29, auth 27, storage 10 tablo verisi). Sonuç: eski kolon ve
  `_XToTag` tablosu kalmadı; join tabloları 0/11/1, `MediaUsage` 1, hem `url` hem `path` taşıyan ek
  dosya 0; canlı sayfalar 200. Vestel logosunun dış URL'i planlandığı gibi silindi.
- **Yedek alma:** yerelde `pg_dump` yok; `docker exec -e PGURL="$DIRECT_URL" supabase_db_cucu sh -c
'pg_dump "$PGURL" -Fc --no-owner' > dosya` (pg_dump 17, sunucu 17.6).
- **Faz 3 genişletme yedeği:** `~/backups/demircucu/backup-2026-11-24-pre-phase3.dump` (genişletmeden hemen
  önce, 436 KB, mode 600, pg_dump 17 yerel Supabase konteynerinden; public 15, auth 27, storage 10
  tablo verisi). Backfill sonucu: join tabloları 0/11/1, `aboutPhotoPath` ve `faviconPath` dolu,
  Vestel logosu dönüştürülmedi (beklenen), 1 ek dosyaya path ve 1 `MediaUsage`, trigger'lar 3.
- **Önceki yedek:** `~/backups/demircucu/backup-2026-11-24-pre-migrate.dump` (migration'dan hemen önce,
  426 KB, mode 600; `pg_restore --list`: public 14, auth 27, storage 10 tablo verisi). Önceki
  `backup-2026-11-24-pre-phase2.dump` güncel değildi (sonradan 1 blog yazısı eklenmiş). Storage
  dosyaları yedekte yok.
- **Uygulama (2026-11-24):** `prisma migrate deploy` 3 migration; `migrate status` güncel;
  `migrate diff` fark yok; `verify-db-lockdown`: RLS'siz tablo yok, `anon`/`authenticated` erişimi
  yok, 3 `auth.users` trigger'ı var, profilsiz kullanıcı 0. Data API production'da kapalı
  (`/rest/v1` 503 PGRST002, önceki 42501 yerine). Canlı sitedeki (eski kod) sayfalar 200.
- **Merge'e kadar eski kod ile yeni şema:** uygulama `postgres` rolüyle bağlanıyor (tablo sahibi,
  `BYPASSRLS`, `FORCE RLS` yok), RLS eski kodu etkilemez. Eski `signUp` önce Supabase'de kullanıcı
  açıp sonra `Profile` oluşturuyor; trigger profili önce oluşturduğu için eski kod unique hatası
  alıp "Profil oluşturulurken hata" gösterir (hesap ve profil yine oluşur, isim boş kalır).
  Dahili SMTP yalnızca takım adreslerine gönderdiği için pratikte kayıt yok; risk düşük.
- **Production `media` bucket:** 4 MB ve izinli türler uygulandı (`ensure-storage-bucket.ts
--apply`); mevcut 8 nesnenin hepsi sınırlar içinde.
- Komutlar: `(set -a; . ./.env.prod.local; set +a; DATABASE_URL=$DIRECT_URL npx prisma migrate deploy && npx tsx scripts/verify-db-lockdown.ts)`

## 7. Ölçümler

**Build süresi (Faz 2, karar A, madde 8).** Türkiye'den yerel makinede, 13 worker:

| Durum                                       | Toplam           | Sayfa üretimi | DB RTT (TCP) |
| ------------------------------------------- | ---------------- | ------------- | ------------ |
| Önce: `main`, DB okumuyor, 3 statik sayfa   | 6,6–9,1 sn       | 0,1 sn        | —            |
| Sonra: yerel Postgres, 102 sayfa, ~43 sorgu | 9,0–9,3 sn       | 0,9 sn        | ~0           |
| Sonra: staging (İrlanda), 102 sayfa         | 11,0–11,1 sn     | 2,2 sn        | 72 ms        |
| Sonra: production (Seul), ölçülmedi         | tahmin ~15–16 sn | ~6–7 sn       | 316 ms       |

Seul tahmini: staging'deki ek süre (1,3 sn) RTT oranıyla (316/72) ölçeklendi. Vercel build'leri ABD
doğusunda çalışıyor (Seul'e RTT ~180–200 ms), yani gerçek ek süre muhtemelen +3–4 sn. Vercel build
loglarıyla doğrulanmalı (Vercel bölgesi `icn1`, Seul'e yakın).

## 8. Açık konular, bekleyen manuel adımlar, bilinen riskler

### Kullanıcının bekleyen manuel adımları

- Admin "Etiketler"de taşıma sonrası düzeltmeler (isteğe bağlı): `swfit` → "Swift"; `git-github`
  → `git`'e birleştir; Numpy / Tensorflow'u AI altına taşı ve yazımını düzelt; gerrit, linux
  (kernel), matter, ocpp, qt creator adları küçük harfli ve kategorisiz.

### Kararlar (2026-11-24)

- Soft 404: Partial Prefetching açık kalıyor; ilk istekte noindex ve sitemap koruması testli.
- CSP değişmiyor. Vestel logosu kendi storage'ımıza yüklendi (Faz 4 sonrası, kullanıcı).
- Frankfurt taşıması yapılmayacak: production Supabase Seul, Vercel `icn1`.
- Leaked password protection yok (ücretsiz plan).
- Faz 3: medya referansları storage path + `MediaFile.path` FK; analitik kendi Postgres'imiz, ham
  veri 90 gün, `DailyStat` kalıcı (saklama ve DNT/GPC davranışı Faz 7'de uygulanacak).

### Açık konular

- **`pdf-csp` E2E tek seferlik hatası (izleniyor, 2026-11-29):** PR 5'in yerel ölçümlerinde
  sekiz tam paralel çalıştırmanın birinde `e2e/pdf-csp.spec.ts` "the pdf.js worker may compile
  WebAssembly; pages may not" bir kez düştü; ayrıntısı kaydedilmemişti. Aynı spec 7 worker ile 15
  kez tekrarlandığında (45 çalıştırma) ve üç tam çalıştırmada tekrar etmedi. Yerelde artık
  başarısız testin trace'i saklanıyor (`retain-on-failure`), CI'da ilk yeniden denemenin trace'i
  alınıyor. **Teşhis (aynı gün, trace ile):** 14 worker'lık stres çalıştırmasında iki `pdf-csp`
  testi ve `images` testi 30 sn test süresini aştı (yeni tohumlanan projenin ilk `page.goto`'su,
  ardından "request context disposed"). Mantık hatası değil, aşırı paralellikte zaman aşımı;
  varsayılan 7 worker'da ve CI'da (2 worker) görülmedi. İzlenmeye devam ediyor; gerekirse bu
  testlere `test.slow()` verilecek.
- **Custom SMTP (Resend önerildi):** ertelendi; kayıt sisteminin geleceğiyle birlikte karar
  verilecek. O zamana kadar production'da doğrulama ve şifre sıfırlama e-postaları yalnızca
  Supabase takım üyelerine gider (dahili servis, saatte 2 e-posta).
- **Yeni API anahtar formatı** (`sb_publishable_` / `sb_secret_`) production'da: ileride ayrı küçük
  bir iş; şimdi değil.

### Sonraki planlar

- **Faz 8 kapanışı:** madde madde durum `docs/design-audit.md` → "Kapanış durumu". Faz 8'in
  kendi maddeleri (hardcoded metin kuralı, uydurma e-posta, admin mobil menü, `/api/e`) çözüldü.
- **Faz 9 için önerilen açık 8A maddeleri** (öncelik sırasıyla):
  1. Proje listesi kartı (bulgu 8): **çözüldü** (#33).
  2. Proje detayı (bulgu 7): **çözüldü** (#33).
  3. Footer'a "Deneyimlerim" linki: **çözüldü** (PR 3).
  4. Sayfa başlığı rozeti ve Hakkımda başlığı: **çözüldü** (PR 3).
  5. Admin header, "Genel bakış", admin/profil metinleri ve koruyucu: **çözüldü** (PR 4); liste
     tablo düzeni sonraya (karar 5b).
  6. pdf.js WebAssembly CSP uyarısı: **çözüldü** (PR 2, worker'a özel CSP).
  7. Küçükler: chip sayaçları, "En çok okunanlar", boş durumlar **çözüldü** (PR 3); 375 px
     dokunma hedefleri ölçümle doğrulandı (PR 6, `target-size`).
  8. Temizlik: `getFeaturedPosts` **silindi** (PR 3); `app/api/track/route.ts` 2026-12-27'den sonra.
- **Faz 9:** kapandı (2026-11-30), özet "Faz 9 kapanışı"nda.
  - Coverage hedefleri (lib ≥ %85, genel ≥ %70): **aşıldı** (#41).
  - E2E kararlılığı: **çözüldü** (PR 5; paylaşılan admin oturumu, admin projesi 3 worker, olay
    tabanlı beklemeler, bulunan kararsızlıklar giderildi).

### Bilinen riskler

- Vercel Hobby'de görsel optimizasyonunun aylık kotası var. Path'ler değişmediği ve TTL 31 gün
  olduğu için kullanım düşük; Vercel Usage sayfasından izlenmeli.

- `next start` altında `updateTag` sonrası ilk istek build-time prerender'ı dönebiliyor (yalnızca
  yerel). Vercel'de tag yayılımı ~2–3 sn; `"use cache: remote"` + 5 sn sonra ikinci geçersizleştirme
  ile Preview'da 7/7 ilk istek güncel; test 15 sn sınırını ve kalıcılığı kontrol ediyor.
- Staging'deki otomasyon admini (`preview-e2e-admin@example.com`) yalnızca staging'de; parolası
  `.env.staging.local`'da.
- `use cache` kayıtları deploy'lar arasında taşınmıyor; build DB okuyor (env ve pooler doğru olmalı;
  session pooler artık hata veriyor).
- `admin-media` deneyim logosu E2E'si ağır paralel yükte 15 sn beklemeyi aşabiliyor (CI'da 2 worker +
  2 retry ile sorun yok).
- Webhook ve cron yalnızca Production'da; Preview/staging'de senkron admin butonuyla.
- Büyük harfli slug'lar (`Spotify-Stream`, `NetMonitor`, `Task-Management-System`) olduğu gibi
  kaldı; istenirse admin'den değiştirilir (eski slug için yönlendirme yalnızca repo yeniden
  adlandırmada otomatik).
