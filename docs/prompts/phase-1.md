# demircucu.com — Kapsamlı Geliştirme Görevi (Claude Code Promptu)

Sen bu repoda (`Decuayer/demircucu.com`) çalışan kıdemli bir full-stack mühendissin. Aşağıda; mevcut sistemin mimarisi, yaptığım ön incelemede tespit edilen sorunlar ve yapılacak 8 ana görev teknik detaylarıyla birlikte tanımlanmıştır. Görevleri aşağıdaki "Çalışma Kuralları" ve "Uygulama Sırası" bölümlerine uyarak yerine getir.

---

## 0. Çalışma Kuralları (önce bunu oku)

1. **Bana danış.** Takıldığın, birden fazla makul seçeneğin olduğu, geri dönüşü zor ya da veriyi etkileyen her noktada durup bana sor. Varsayım yaparak ilerleme. Özellikle şu durumlarda mutlaka sor:
   - Production veritabanını etkileyen her işlem (migration, veri taşıma, silme, birleştirme).
   - Yeni bir ücretli servis, yeni bir harici bağımlılık kategorisi (örn. analytics sağlayıcısı) veya yeni bir ortam değişkeni/secret gerektiren kararlar.
   - Tasarımda marka/kimlik değiştiren kararlar (renk paleti, tipografi, sayfa yapısının kaldırılması).
   - İçerik silme veya birleştirme (örn. birbirinin kopyası görünen projeler).
   - Bu dokümanın "Danışma Noktaları" bölümünde listelenen tüm maddeler.
     Soruyu sorarken seçenekleri, her birinin artı/eksisini ve kendi önerini kısaca yaz.
2. **Next.js 16 kullanılıyor.** `AGENTS.md` uyarısına uy: kod yazmadan önce ilgili konunun dokümanını `node_modules/next/dist/docs/` altından oku. Özellikle: `middleware.ts` → `proxy.ts` geçişi, caching (`"use cache"`, `cacheTag`, `revalidateTag`, `updateTag`), `after()`, route handlers, `next/image` yapılandırması, server actions güvenliği. Deprecation uyarılarını dikkate al.
3. **Prisma 7 + `@prisma/adapter-pg`** kullanılıyor; Prisma 7 dokümantasyonuna göre ilerle (`prisma.config.ts` mevcut).
4. **Faz faz çalış.** Her faz için ayrı branch (`feat/...`, `fix/...`, `chore/...`), Conventional Commits formatında anlamlı commit'ler ve faz sonunda bana özet: ne yapıldı, nasıl test edildi, açık kalan konular. Bir faz bitmeden diğerine geçme.
5. **Önce test altyapısı.** Kod değiştirmeden önce Faz 1'deki test altyapısını kur ki sonraki değişiklikler test ile korunsun.
6. **Lint, typecheck, test ve build her fazın sonunda temiz geçmeli.** `any` kullanımını azalt; yeni kodda `any` kullanma.
7. **i18n kuralı:** UI'da görünen her metin `messages/tr.json` ve `messages/en.json` içinde olmalı. Hardcoded Türkçe/İngilizce string bırakma.
8. **Gizli bilgi:** `.env*` dosyalarını commit etme. Yeni her değişkeni `.env.example` içine açıklamasıyla ekle.

---

## 1. Mevcut Sistem Özeti

**Teknoloji yığını**

- Next.js 16.2 (App Router, React 19.2, React Compiler aktif), TypeScript
- next-intl 4 (`tr` varsayılan, `en`), rotalar `app/[locale]/...`
- Tailwind CSS 4, shadcn/ui (base-ui), framer-motion, lucide-react, sonner
- Prisma 7 (PostgreSQL, Supabase üzerinde) + `pg` Pool adapter (`lib/prisma.ts`)
- Supabase Auth (`@supabase/ssr`), Supabase Storage (`media` bucket, service role ile upload — `lib/supabase/storage.ts`)
- TipTap rich text editor (HTML olarak DB'ye kaydediliyor)
- Muhtemel hosting: Vercel (doğrula; değilse bana sor)

**Veri modeli (`prisma/schema.prisma`)**

- `Profile` (Supabase `auth.users.id` ile eşleşir, `role: USER | ADMIN`)
- `Tag` (`nameTr`, `nameEn`, `slug` — üçü de unique) ↔ `Experience`, `Project`, `BlogPost` (implicit M2M)
- `Experience`, `Project`, `BlogPost` (TR/EN alan çiftleri, `files` JSON, `images String[]`)
- `Comment`, `Like` (blog etkileşimleri), `ContactMessage`
- `MediaFile` (medya kütüphanesi: `name, url, type, size, bucket, path, usedIn`)
- `SiteSettings` (tek satır `id="main"`; hero, about, `skills` JSON (yüzdelik seviyeli), `hobbies` JSON, sosyal linkler, SEO)
- `prisma/migrations` klasörü **yok** (muhtemelen `db push` ile yönetilmiş).

**Akış**

- Public sayfalar: server component (`page.tsx`) veriyi server action dosyalarından (`app/actions/*.ts`) çeker, tamamı client component olan `client.tsx`'e prop olarak geçer.
- Admin: `app/[locale]/admin/layout.tsx` Supabase `getUser()` + Prisma rol kontrolü yapar. CRUD işlemleri `app/actions/admin.ts` içindeki `requireAdmin()` korumalı server action'lar ile.
- Upload: `POST /api/upload` (admin kontrolü) → Supabase Storage → `MediaFile` kaydı.
- Etiketler: `components/ui/tag-selector.tsx` serbest metin alır, **küçük harfe çevirir**; form tarafında `slug = tag.toLowerCase().replace(/[^a-z0-9]+/g,'-')` ile üretilir, `nameTr = nameEn = tag`.

**Canlı sitedeki içerik durumu (inceleme anı)**

- 14 proje (hiçbirinde tag yok, görsel yok, çoğunda açıklama yalnızca tek satır özet), 1 deneyim (Vestel Mobility), 1 blog yazısı (`viewCount = 0`).
- About sayfasında yüzdelik skill listesi (Python 90%, "Makina Öğrenimi" 80% vb.).
- Tatum proje kartında, yanlışlıkla yapıştırılmış bir prompt metni (link metni olarak) ve boşluk/Türkçe karakter içeren bozuk bir link var; hangi alanda olduğunu DB'den tespit et (veri hatası — Görev 4 kapsamında bana raporla, kendin silme).

**GitHub hesabı (`Decuayer`)**: 26 public, fork olmayan repo. Topic kullanımı tutarsız:

- Yazım hataları: `embeded-systems`, `genereative-ai`
- Dil/teknoloji adları GitHub kısıtları nedeniyle farklı yazılmış: `cplusplus`, `csharp`, `dotnet8`, `nodejs`, `nextjs`
- Skill olmayan topic'ler: `website`, `desktop-app`, `mobile-app`, `flyrank`, `vestel`, `enterprise`, `game`, `crud`
- Topic'i olmayan repolar: `ce477-data-science-term-project`, `eee461-dualkey`, `se302-term-project`
- README örnekleri: `aegis-dispatch` README'si `github.com/.../raw/main/docs/images/*.png` mutlak URL'leri, shields.io badge'leri, 2 adet Mermaid diyagramı (`flowchart`, `stateDiagram-v2`), GitHub alert blokları (`> [!NOTE]`), tablolar ve `docs/*.pdf` dosyalarına `github.com/.../blob/main/...` linkleri içeriyor. Diğer repolarda göreli yollar (`./images/x.png`), HTML `<img width=...>` ve `<picture>` kullanımı olabilir; hepsi desteklenmeli.

---

## 2. Ön İncelemede Tespit Edilen Sorunlar

Bu liste başlangıç noktasıdır; kendi denetimini de yap ve bulduğun ek sorunları faz özetlerinde raporla.

### 2.1 Güvenlik

| #   | Sorun                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Konum                                                      | Önem   |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- | ------ |
| S1  | Prisma tabloları büyük olasılıkla Supabase `public` şemasında. RLS kapalıysa, istemciye açık olan publishable/anon key ile Supabase REST (PostgREST) üzerinden tablolar okunabilir/yazılabilir; örneğin `Profile.role` alanı `ADMIN` yapılabilir. **Önce doğrula** (Supabase SQL: `select relname, relrowsecurity from pg_class ...`; `anon`/`authenticated` rollerinin tablo yetkileri). Çözüm önerisi: tüm Prisma tablolarında RLS'i açıp politika tanımlamamak (Prisma servis bağlantısı RLS'i bypass eder) veya `anon`/`authenticated` rollerinden yetkileri `REVOKE` etmek ya da tabloları ayrı bir şemaya taşımak. Hangi yöntemi uygulayacağını uygulamadan önce bana sor. | DB                                                         | Kritik |
| S2  | `lib/supabase/middleware.ts` içindeki `updateSession` hiçbir yerde çağrılmıyor; oturum token'ları yenilenmiyor. Ayrıca fonksiyon `supabase.auth.getUser()` çağırmıyor. Next 16'da `middleware.ts` yerine `proxy.ts` kullanılmalı; next-intl middleware'i ile Supabase oturum yenilemesi tek proxy'de birleştirilmeli.                                                                                                                                                                                                                                                                                                                                                            | `middleware.ts`, `lib/supabase/middleware.ts`              | Yüksek |
| S3  | `"use server"` dosyalarından export edilen her fonksiyon public bir endpoint'tir. `getAllBlogPostsForAdmin`, `getAllProjectsForAdmin`, `getAllExperiencesForAdmin`, `incrementViewCount`, `getPostInteractions` yetki kontrolü olmadan export ediliyor; yayımlanmamış taslaklar sızabilir, view sayacı dışarıdan şişirilebilir. Okuma fonksiyonlarını `import "server-only"` ile korunan bir data access katmanına (`lib/data/*`) taşı; server action dosyalarında yalnızca mutation'lar kalsın ve her biri yetki kontrolü yapsın.                                                                                                                                               | `app/actions/*`                                            | Yüksek |
| S4  | Stored XSS: `dangerouslySetInnerHTML` sanitize edilmeden kullanılıyor (blog içeriği, proje açıklaması, deneyim detayı, about bio). README'ler de HTML'e dönüşeceği için tek bir merkezi sanitizer şart (`rehype-sanitize` veya `isomorphic-dompurify`, GitHub benzeri allowlist; `javascript:` URL'leri, event handler attribute'ları, `<script>`, `<iframe>` engellenmeli). Kaydetme sırasında da sanitize et.                                                                                                                                                                                                                                                                  | `blog/[slug]`, `projects/[id]`, `experience/[id]`, `about` | Yüksek |
| S5  | Server action'larda girdi doğrulaması yok (`data: any`). `updateSiteSettings(data)` gelen objeyi doğrudan `prisma.upsert`'e veriyor (mass assignment). Tüm action'lara `zod` şemaları ekle; hata mesajlarında `error.message` istemciye sızdırılmasın.                                                                                                                                                                                                                                                                                                                                                                                                                           | `app/actions/*`                                            | Yüksek |
| S6  | Upload güvenliği: sunucu tarafında MIME/uzantı allowlist yok (SVG/HTML yüklenebilir), magic-byte kontrolü yok, `folder` parametresi doğrulanmıyor, her upload'da `listBuckets` çağrılıyor. Allowlist + magic-byte kontrolü (`file-type`), klasör enum'u, boyut limitleri tür bazında.                                                                                                                                                                                                                                                                                                                                                                                            | `app/api/upload/route.ts`, `lib/supabase/storage.ts`       | Orta   |
| S7  | Rate limiting yok: login, register, contact formu, yorum, beğeni. Brute force ve spam'e açık. Upstash Ratelimit veya Postgres tabanlı basit limitleyici öner (hangisi olacağını sor). Contact formuna honeypot + uzunluk limitleri; isteğe bağlı Cloudflare Turnstile (sor).                                                                                                                                                                                                                                                                                                                                                                                                     | auth, contact, blog_interaction                            | Orta   |
| S8  | `addComment` / `toggleLike` istemciden gelen `pathToRevalidate` ile `revalidatePath` çağırıyor; rastgele path cache'i temizlenebilir. Path'i sunucuda slug'dan üret. Yorumlara uzunluk limiti ve moderasyon (admin panelden gizle/sil) ekle.                                                                                                                                                                                                                                                                                                                                                                                                                                     | `app/actions/blog_interaction.ts`                          | Orta   |
| S9  | Kayıt: sunucu tarafında parola politikası yok, `prisma.profile.create` başarısız olursa Supabase'te yetim kullanıcı kalıyor (profil oluşturma için `auth.users` trigger'ı veya idempotent upsert-on-login öner), e-posta doğrulama akışı kullanıcıya bildirilmiyor. "Şifremi unuttum" butonu işlevsiz. `signOut` locale'siz `/`'a yönlendiriyor. Auth callback route'u (`/auth/callback`, `exchangeCodeForSession`) yok.                                                                                                                                                                                                                                                         | `app/actions/auth.ts`, `auth/*`                            | Orta   |
| S10 | Güvenlik header'ları yok: CSP (README görselleri/badge'ler, Supabase, Vercel için allowlist), HSTS, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `frame-ancestors`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | `next.config.ts` / `proxy.ts`                              | Orta   |
| S11 | `supabaseAdmin` (service role) modül seviyesinde oluşturuluyor; dosyaya `import "server-only"` ekle ve env yoksa açık hata ver.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | `lib/supabase/storage.ts`                                  | Düşük  |
| S12 | `prisma` Pool'u serverless ortamda limitsiz; Supabase pooler (transaction mode, port 6543) ve `max` ayarı ile bağlantı tükenmesini önle.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | `lib/prisma.ts`                                            | Düşük  |

### 2.2 Performans ve Görseller

- `components/layout/header.tsx` her istekte `getCurrentUser()` (cookies) çağırıyor; bu, root layout üzerinden **tüm sayfaları dinamik** yapıyor ve `export const revalidate = 3600` tanımlarını etkisiz bırakıyor. Kullanıcı durumunu ayrı, küçük bir client/server island'a taşı (örn. `Suspense` içinde ayrı component veya client tarafında session fetch); public sayfalar statik/ISR kalsın.
- `getSiteSettings()` hem `generateMetadata` hem layout'ta ayrı ayrı çağrılıyor; `React.cache` / `"use cache"` ile tekilleştir. Ayrıca okuma sırasında satır oluşturuyor (read-path'te write); seed'e taşı.
- Tüm görseller düz `<img>` (about foto, proje logosu, medya kütüphanesi, editör görselleri): `width/height` yok (CLS), lazy loading yok, orijinal boyutta PNG servis ediliyor (about fotoğrafı ham Supabase URL'i). `next/image` kullan; upload sırasında `sharp` ile boyut sınırlama, WebP/AVIF varyantı, `width/height` ve `blurDataURL` üret ve `MediaFile`'a kaydet.
- Sayfaların tamamı `"use client"`; framer-motion tüm içerik için yükleniyor. Statik içeriği server component'e çevir, animasyonu yalnızca gereken küçük client parçalarda tut, `prefers-reduced-motion`'a saygı göster.
- `generateMetadata` başlık şablonunda hata: `` `%s | ${title}}` `` (fazladan `}`). Sayfa bazlı metadata yok (her sayfa aynı başlık).

### 2.3 Tasarım ve İçerik Tutarlılığı

- Ana sayfa hero: `heroSub` hem badge'de hem paragraf olarak tekrar ediyor ("Bilgisayar Mühendisi" üç kez görünüyor); `heroTitle` fallback mantığı başlığı iki kez basabiliyor.
- "Son Blog Yazıları" bölümü `viewCount`'a göre sıralıyor (en yeni değil). `incrementViewCount` hiç çağrılmıyor; "En Çok Okunanlar" sekmesi bu yüzden anlamsız.
- Okuma süresi HTML karakter sayısı / 1000 ile hesaplanıyor; HTML'den temizlenmiş kelime sayısı / ~200 kullan.
- Tarih formatları tutarsız (`toLocaleDateString()` — "5/4/2026" belirsiz, `formatDate` — "04.05.2026", "Haz 2025"). Locale'e göre tek bir `Intl.DateTimeFormat` yardımcı fonksiyonu kullan.
- Footer: sosyal linkler ham URL metni olarak görünüyor, "Deneyimlerim" linki eksik, contact e-postası yoksa `info@demircucu.com` uydurma fallback'i var.
- Hardcoded Türkçe metinler (EN sayfada da Türkçe görünür): "Ekli Dosyalar", "dk okuma", "Gönderiliyor...", "Kullanıcı", "Medya" (admin menü), login alt başlığı, CTA fallback metinleri, tag-selector placeholder/yardım metni, form toast mesajları, register "Şifreler eşleşmiyor.".
- About: yüzdelik skill barları (profesyonel portföylerde önerilmeyen bir kalıp) ve fotoğraf yoksa emoji fallback'i. Görsel `alt="Profile"` genel ve İngilizce.
- Etiketler küçük harfe zorlanıyor ("c++", "linux (kernel)"); `c++` ve `c#` aynı slug'a (`c-`) düşüyor; Türkçe karakterler slug'da kayboluyor.
- Proje slug'ları tutarsız (`Spotify-Stream`, `NetMonitor` büyük harfli).
- `not-found.tsx`, `error.tsx`, `loading.tsx` yok. `sitemap.ts`, `robots.ts`, OpenGraph görselleri, JSON-LD (`Person`, `BlogPosting`, `SoftwareSourceCode`) yok. hreflang alternates yok.
- `next-themes` kurulu ama tema sağlayıcı yok; site `dark` class'ına sabitlenmiş.
- Admin sidebar mobilde tamamen gizli (mobil admin navigasyonu yok).

### 2.4 Repo Kalitesi

- README, `create-next-app` şablonu.
- Test yok, CI/CD yok, `.env.example` yok, `prisma/migrations` yok, Prettier yok, pre-commit hook yok, `engines`/`.nvmrc` yok, LICENSE yok.
- `package.json` adı `cucu`.

---

## 3. Görevler

### Görev 1 — GitHub Entegrasyonu ve Proje Sisteminin Yeniden Tasarımı

**Amaç:** Projeler bölümü GitHub repolarından otomatik beslensin. Repo açıklaması, topic'leri, dili, yıldızları, README'si (tam GitHub kalitesinde formatlı), README içindeki görseller ve repodaki doküman PDF'leri sitede kusursuz gösterilsin. README görselleri kendi medya kütüphaneme aktarılarak (mirror) servis edilsin.

**1.1 Veri modeli (öneri — uygulamadan önce son halini bana göster)**

- `Project` modelini genişlet (manuel projeleri bozmadan):
  - `source` enum: `MANUAL | GITHUB`
  - `githubRepoId Int? @unique`, `githubFullName String?`, `defaultBranch String?`
  - `githubDescription String?`, `homepage String?`, `primaryLanguage String?`, `languages Json?` (byte oranları), `stars Int`, `forks Int`, `isArchived Boolean`, `pushedAt DateTime?`, `repoCreatedAt DateTime?`
  - `readmeMarkdown String? @db.Text`, `readmeHtml String? @db.Text` (sanitize edilmiş, URL'leri yeniden yazılmış hali), `readmeSha String?`, `readmeEtag String?`
  - `lastSyncedAt DateTime?`, `syncStatus` enum (`OK | ERROR | PENDING`), `syncError String?`
  - Mevcut `titleTr/En`, `summaryTr/En`, `descriptionTr/En` alanları **override** olarak kalır: boşsa GitHub verisi kullanılır, doluysa override öncelikli. Senkronizasyon override alanlarının üzerine asla yazmaz.
- Yeni `ProjectDocument` modeli: `id, projectId, title, repoPath, mediaFileId, mimeType, size, sha, order` (README'den ve repo ağacından bulunan PDF'ler).
- `MediaFile` modelini genişlet: `source` enum (`UPLOAD | GITHUB`), `originUrl String?`, `repoFullName String?`, `contentHash String? @unique` (sha256, tekrar yüklemeyi önler), `width Int?`, `height Int?`, `blurDataUrl String?`, `alt String?`. Kullanım takibi için `MediaUsage` (`mediaFileId, entityType, entityId`) ekle; kullanımda olan dosyanın silinmesini engelle veya uyar.
- Etiket ilişkisi için Görev 2'deki açık join tablolarını kullan (`ProjectTag` + `source: GITHUB | MANUAL`) ki senkronizasyon manuel etiketleri silmesin.

**1.2 Senkronizasyon servisi (`lib/github/*`, `server-only`)**

- GitHub REST API v2022-11-28, fine-grained PAT (`GITHUB_TOKEN`, yalnızca public repo okuma) ile. Token yoksa anonim modda çalışsın ama uyarı versin (60 istek/saat limiti).
- Kullanılacak uç noktalar:
  - `GET /users/{username}/repos?per_page=100&type=owner&sort=pushed` (pagination'ı `Link` header ile yönet; `topics` alanı bu yanıtta gelir)
  - `GET /repos/{owner}/{repo}/readme` (`Accept: application/vnd.github.raw+json`), `GET /repos/{owner}/{repo}/languages`
  - `GET /repos/{owner}/{repo}/git/trees/{default_branch}?recursive=1` (PDF ve doküman tespiti; `truncated` durumunu ele al)
- `ETag` / `If-None-Match` ile koşullu istek (304 yanıtları rate limit'ten düşmez); `X-RateLimit-Remaining` takibi; exponential backoff.
- Filtreleme: fork ve archived repolar varsayılan olarak hariç (ayar ile değiştirilebilir). Yeni bulunan repo **varsayılan olarak yayımlanmamış (draft)** gelsin; admin panelden yayımlanır. (Bu varsayılanı onaylamam için bana sor.)
- Tetikleyiciler:
  1. Admin paneldeki "Şimdi Senkronize Et" butonu (tümü veya tek repo) + son senkron durumu/log görünümü.
  2. Zamanlanmış görev: `GET /api/cron/github-sync`, `Authorization: Bearer ${CRON_SECRET}` kontrolü; Vercel Cron (`vercel.json`). Vercel Hobby planı günde bir çalıştırmaya izin verir — planı bana sor.
  3. Opsiyonel GitHub webhook: `POST /api/webhooks/github`, `X-Hub-Signature-256` HMAC-SHA256 doğrulaması (`crypto.timingSafeEqual`), `push` (default branch) ve `repository` olaylarında yalnızca ilgili repoyu senkronize et.
- Senkron sonunda `revalidateTag("projects")`, `revalidateTag("project:{slug}")`, `revalidateTag("skills")`.
- Slug: repo adından üretilir, küçük harf, kararlı (repo yeniden adlandırılırsa `githubRepoId` ile eşleştir, eski slug'dan 301 yönlendirme için `ProjectSlugHistory` öner).
- Mevcut 14 manuel projeyi `githubUrl` üzerinden ilgili repolarla eşleştiren tek seferlik bir eşleme script'i yaz (`scripts/link-existing-projects.ts`). Eşleşme sonuçlarını önce kuru çalıştırma (`--dry-run`) çıktısı olarak bana göster; `Game Catalog` ve `NetMonitor` kayıtlarında `githubUrl` boş, ama `Game-Catalog` ve `NetMonitor` repoları mevcut. "demircucu.com" ile "Personal Portfolio" (`cucu-s-portfolio`) ve "Neural Network Basics" ile "NN from Scratch (Karpathy)" içerik olarak çakışıyor; birleştirme/gizleme kararını bana bırak.

**1.3 README render pipeline (sync sırasında çalışır, sonuç `readmeHtml`'e yazılır; her istekte render edilmez)**

- `unified` + `remark-parse` + `remark-gfm` (tablo, görev listesi, üstü çizili, autolink, dipnot) + GitHub alert desteği (`> [!NOTE]`, `[!TIP]`, `[!IMPORTANT]`, `[!WARNING]`, `[!CAUTION]`) + `remark-rehype` (`allowDangerousHtml`) + `rehype-raw` + **`rehype-sanitize` (GitHub benzeri schema)** + `rehype-slug` + `rehype-autolink-headings` + sözdizimi vurgulama (`shiki` / `rehype-pretty-code`, dark/light tema).
- Emoji shortcode'ları (`:rocket:`) GitHub'daki gibi render edilsin.
- **Mermaid:** ` ```mermaid ` blokları sanitize sonrası `<div data-mermaid>` olarak işaretlensin; istemcide `mermaid` kütüphanesi yalnızca bu blok varsa ve görünür olduğunda dinamik import ile yüklensin (`securityLevel: "strict"`, site temasına uygun tema). Alternatif olarak sync sırasında SVG'ye önceden render etmeyi değerlendir ve bana iki seçeneği karşılaştırarak sun.
- **URL yeniden yazma kuralları** (birim testleriyle kapsanmalı):
  - Göreli görsel yolları (`./docs/a.png`, `docs/a.png`, `../a.png`, `/a.png`) → README'nin repo içindeki konumuna göre çözülür → `https://raw.githubusercontent.com/{owner}/{repo}/{branch}/{path}`.
  - `https://github.com/{o}/{r}/raw/{ref}/{path}`, `.../blob/{ref}/{path}?raw=true` → raw URL'e normalize.
  - `https://github.com/user-attachments/assets/...` ve `private-user-images` URL'leri → yönlendirme takip edilerek indirilmeli.
  - HTML `<img src width height align>` ve `<picture><source srcset media="(prefers-color-scheme: dark)">` desteklenmeli; sitenin temasına göre doğru kaynak seçilmeli.
  - Göreli linkler (`./CONTRIBUTING.md`, `docs/x.md`) → `https://github.com/{o}/{r}/blob/{branch}/{path}`, harici olarak açılır.
  - Repodaki PDF linkleri → sitedeki doküman görüntüleyicisine (`/projects/{slug}/docs/{docId}`) yönlendirilir.
  - Anchor linkleri (`#installation`) `rehype-slug` ile üretilen id'lerle uyumlu olmalı.
  - Shields.io / badge görselleri (SVG, dinamik) mirror edilmez; harici olarak kalır, CSP ve `next/image` allowlist'ine eklenir (veya `unoptimized`).
- **Görsel mirror'lama (medya kütüphanesi entegrasyonu):**
  - README'de bulunan her repo görseli indirilir → içerik tipi ve boyut doğrulanır (allowlist: png, jpg, jpeg, gif, webp, avif, svg; boyut limiti örn. 10 MB) → `sha256` hesaplanır → `MediaFile.contentHash` ile tekilleştirilir → `sharp` ile optimize edilir (GIF animasyonları korunur; SVG'ler sanitize edilir veya yalnızca `<img>` ile servis edilir) → Supabase Storage `media/github/{repo}/{hash}.{ext}` yoluna yüklenir → `MediaFile` (`source: GITHUB`, `originUrl`, `repoFullName`, `width`, `height`, `blurDataUrl`) oluşturulur → README HTML'deki `src` mirror URL ile değiştirilir ve `width/height/loading="lazy"/decoding="async"` eklenir.
  - Repo görseli değişirse (yeni hash) yeni kayıt oluşur; artık hiçbir yerde kullanılmayan GitHub kaynaklı medya için temizleme (garbage collection) aracı ekle ama otomatik silme yapma; admin onayıyla silinsin.
  - Medya kütüphanesi UI'ı: kaynak filtresi (Yüklenen / GitHub), repo filtresi, kullanım yerleri, boyut/çözünürlük bilgisi.
- **PDF dokümanlar:** Repo ağacında `docs/` altındaki ve README'den linklenen `.pdf` dosyaları tespit edilir → mirror edilir (boyut limitini bana sor; örn. 25 MB) → `ProjectDocument` oluşturulur. Proje sayfasında `react-pdf` (pdf.js) ile lazy-load edilen bir görüntüleyici: sayfa gezinme, yakınlaştırma, tam ekran, indirme butonu, mobil uyumlu (iOS Safari'de `<iframe>` PDF önizlemesi güvenilir olmadığı için pdf.js tabanlı çözüm). Worker dosyası doğru yapılandırılmalı.

**1.4 Proje sayfaları**

- Liste (`/projects`): GitHub'dan gelen veriyle kart (başlık, özet, birincil dil, topic/skill chip'leri, yıldız, son güncelleme), filtre (skill/etiket, dil), arama, sıralama (öne çıkan, son güncellenen, yıldız). URL query parametreleriyle (`?skill=python&sort=updated`) paylaşılabilir filtre.
- Detay (`/projects/[slug]`): başlık, özet, aksiyonlar (GitHub, canlı site), meta bilgiler (dil dağılımı çubuğu, yıldız, fork, lisans, son push), skill chip'leri (Görev 2 skill sayfasına link), sekmeler veya bölümler: **README**, **Dokümanlar** (PDF görüntüleyici), **Galeri** (README görsellerinden lightbox), varsa manuel ek açıklama. README `prose` stilleri GitHub görünümüne yakın: tablolar yatay kaydırılabilir, kod bloklarında kopyalama butonu, başlık anchor'ları, içindekiler (TOC) yan menüsü (uzun README'lerde).
- README'ler genelde İngilizce; TR sayfada TR override özeti varsa onu göster, README'yi orijinal dilinde göster ve küçük bir "Orijinal dilinde gösteriliyor" notu ekle. (TR çeviri stratejisini bana sor: manuel override mı, otomatik mi.)
- Admin proje listesi: kaynak sütunu (GitHub/Manuel), senkron durumu, yayımla/öne çıkar/sırala, override alanlarını düzenleme, "README'yi yeniden işle" butonu, hata mesajları.

**Kabul kriterleri**

- `aegis-dispatch` README'si sitede GitHub'dakiyle aynı içerikte, tüm görseller (mirror edilmiş) görünür, Mermaid diyagramları çizilmiş, alert blokları stilli, iki PDF site içinde açılabilir durumda.
- Göreli yol, `<img>`, `<picture>`, `raw`, `blob?raw=true`, `user-attachments` örneklerini içeren fixture README'ler için snapshot ve birim testleri geçiyor.
- XSS payload'ları içeren fixture README sanitize ediliyor (test ile kanıtlı).
- Senkronizasyon idempotent: iki kez çalıştırmak çift kayıt/çift medya üretmiyor; override alanları korunuyor.

---

### Görev 2 — Etiket (Tag) Sistemi ve Skill Ağacı

**Amaç:** Skiller GitHub repo topic'lerinden türetilsin. Tag sistemi projeler, deneyimler ve bloglar dahil gereken her yerde aktif olsun. Bu etiketler hiyerarşik bir skill ağacı oluştursun. Bir skill'e tıklandığında o skill'in hangi projelerde, deneyimlerde ve blog yazılarında kullanıldığı gösterilsin. Bu bölüm hatasız olmalı; veri bütünlüğü testlerle garanti altına alınmalı.

**2.1 Veri modeli (öneri)**

- `Tag` modeli kanonik skill/etiket kaydı olur:
  - `slug String @unique` (kanonik, örn. `cpp`, `csharp`, `dotnet`, `nodejs`, `nextjs`, `machine-learning`)
  - `name String` (görünen kanonik ad, doğru büyük/küçük harf ve özel karakterlerle: `C++`, `C#`, `.NET`, `Node.js`, `Next.js`, `PyTorch`, `NumPy`, `TensorFlow`)
  - `nameTr String?`, `nameEn String?` (yalnızca çevrilmesi gereken kavramlar için; örn. "Makine Öğrenmesi" / "Machine Learning"). `@unique` kısıtlarını kaldır.
  - `aliases String[]` (eşleme için: `cplusplus`, `cpp`, `c++`; `embeded-systems` → `embedded-systems`; `genereative-ai` → `generative-ai`)
  - `kind` enum: `LANGUAGE | FRAMEWORK | LIBRARY | DATABASE | TOOL | PLATFORM | CLOUD | CONCEPT | DOMAIN | TOPIC`
  - `parentId String?` (self-relation; ağaç yapısı, örn. `Yapay Zeka > Derin Öğrenme > PyTorch`, `Web > Frontend > React > Next.js`)
  - `isSkill Boolean` (skill ağacında görünsün mü; `website`, `desktop-app`, `flyrank`, `vestel`, `enterprise` gibi topic'ler `false`)
  - `icon String?` (simple-icons slug'ı), `descriptionTr/En String?`, `order Int`, `hidden Boolean`
- Kategoriler için ayrı `SkillCategory` modeli mi yoksa `parentId` ile kök düğümler mi kullanılacağını değerlendir, önerini gerekçesiyle sun.
- Açık join tabloları: `ProjectTag`, `ExperienceTag`, `BlogPostTag` (`entityId, tagId, source: GITHUB | MANUAL | LANGUAGE`, `createdAt`), `@@id([entityId, tagId])`.
- `UnmappedTopic` / inceleme kuyruğu: GitHub'dan gelen ve hiçbir tag/alias ile eşleşmeyen topic'ler admin onayına düşer (yeni tag olarak oluştur / mevcut bir tag'e alias olarak bağla / yok say).

**2.2 Normalizasyon ve eşleme (`lib/tags/normalize.ts`, birim testleriyle %100 kapsanmalı)**

- `canonicalize(input)`: trim, Unicode NFKC, küçük harf, özel durum tablosu (`c++→cpp`, `c#→csharp`, `f#→fsharp`, `.net→dotnet`, `node.js→nodejs`, `next.js→nextjs`, `vue.js→vuejs`), Türkçe karakterlerin güvenli dönüşümü (`ı→i`, `ş→s`, `ğ→g`, `ü→u`, `ö→o`, `ç→c`), boşluk/alt çizgi → tire, ardışık tireleri birleştir.
- `resolveTag(input)`: önce `slug`, sonra `aliases` üzerinden eşleşme; yoksa `UnmappedTopic`.
- Çakışma testi: `c`, `c++`, `c#` farklı slug'lara düşmeli; `React` / `react` / `REACT` aynı tag'e düşmeli.
- GitHub'daki dil (`primaryLanguage`, `languages`) skill kaynağı olarak eklensin mi? Önerini sun ve bana sor (öneri: `source: LANGUAGE` ile eklenip ayrı gösterilebilir).
- GitHub topic'lerindeki yazım hatalarını (örn. `embeded-systems`, `genereative-ai`) alias ile çöz ve ayrıca bana GitHub tarafında düzeltilmesi gereken topic'lerin bir listesini ver.

**2.3 Taşıma (migration)**

- Mevcut `Tag` kayıtlarını yeni yapıya taşıyan, idempotent ve `--dry-run` destekli bir script (`scripts/migrate-tags.ts`): küçük harfli kopyaları birleştir, `c-` gibi bozuk slug'ları düzelt, kanonik adları ata, ilişkileri yeni join tablolarına taşı.
- `SiteSettings.skills` (yüzdelik JSON) kaldırılacak; içeriği tag'lere eşlenecek. `hobbies` kalır.
- Çalıştırmadan önce yedek alınmasını ve dry-run çıktısını bana onaylatmayı unutma.

**2.4 Arayüz**

- Yeni `TagSelector`: mevcut tag'lerden otomatik tamamlama (`cmdk` mevcut), alias ile arama, kanonik adı gösterme, yeni tag oluşturma diyalogu (kind, parent, isSkill seçimi), küçük harfe zorlama yok. Proje, deneyim ve blog formlarında kullanılsın. GitHub kaynaklı etiketler projede kilitli rozetle gösterilsin (manuel olarak kaldırılamaz, yalnızca gizlenebilir).
- Admin `Skills` sayfası: ağaç görünümü (sürükle-bırak ile parent/sıra değiştirme), birleştirme (merge) aracı, alias yönetimi, `isSkill`/`hidden` anahtarları, kullanım sayıları, `UnmappedTopic` kuyruğu.
- Public:
  - `/skills` sayfası (ve About sayfasında yüzdelik barların yerine): kategori/ağaç düzeninde skill'ler, her biri için kullanım sayısı (X proje, Y deneyim, Z yazı), simge, filtre ve arama.
  - `/skills/[slug]` detay sayfası: açıklama, üst/alt skill'ler, bu skill'in geçtiği **projeler**, **deneyimler** ve **blog yazıları** (yalnızca `published` içerik), ilk/son kullanım zamanı (deneyim tarihleri ve repo `pushedAt` üzerinden), ilgili skill'ler.
  - Sitedeki tüm skill/etiket chip'leri (proje kartı, proje detayı, deneyim, blog) tıklanabilir olsun ve `/skills/[slug]`'a gitsin. Hızlı önizleme için hover/press ile açılan popover (kullanım sayıları + "Tümünü gör") değerlendir.
  - `/projects?skill=`, `/blog?tag=`, `/experience?skill=` filtreleri.
- SEO: her skill sayfası için metadata, sitemap'e dahil.

**2.5 Bütünlük garantileri (testlerle)**

- Ağaçta döngü olamaz (parent zinciri testi + yazma sırasında kontrol).
- Alias'lar tag'ler arasında benzersiz; bir alias başka bir tag'in slug'ı olamaz.
- Yayımlanmamış içerik sayımlara ve public listelere girmez.
- Tag silme/merge işlemi ilişkileri kaybetmez (transaction).
- Sync sonrası her GitHub topic'i ya bir tag'e bağlı ya da `UnmappedTopic` kuyruğunda.

---

### Görev 3 — Testler ve CI/CD

**Amaç:** Profesyonel seviyede, kapsamlı test altyapısı ve CI/CD süreçleri.

**3.1 Test altyapısı**

- **Unit / component:** Vitest + `@testing-library/react` + `jsdom` (veya `happy-dom`), `@testing-library/user-event`. Kapsam: `lib/tags/*`, `lib/github/*` (URL yeniden yazma, pipeline), `lib/i18n-utils`, tarih/okuma süresi yardımcıları, zod şemaları, sanitizer, form component'leri, `TagSelector`.
- **API mock:** MSW ile GitHub API (rate limit, 304, pagination, truncated tree, 404 README durumları).
- **Integration:** Gerçek PostgreSQL'e karşı (CI'da `services: postgres`, lokalde `docker compose`). Prisma migration'ları test DB'ye uygulanır, her test transaction/rollback veya truncate ile izole. Kapsam: server action'lar (yetkisiz kullanıcı reddedilir, admin başarılı), senkronizasyon idempotency, tag migration script'i, analytics toplama ve agregasyon.
- **Yetkilendirme matrisi testi:** her mutation server action'ı ve her admin route handler'ı için anonim / USER / ADMIN senaryoları otomatik test edilir (tek bir yerden listelenip parametrik test).
- **E2E:** Playwright (Chromium + WebKit + mobil viewport). Senaryolar: iki dilde tüm public sayfalar açılıyor; dil değiştirme; login/logout/kayıt/şifre sıfırlama (Supabase test projesi veya lokal Supabase CLI — hangisi olacağını sor); admin proje/deneyim/blog CRUD; GitHub sync (mock); README sayfasında görseller yükleniyor (kırık görsel yok kontrolü: tüm `img` elementlerinin `naturalWidth > 0`); PDF görüntüleyici açılıyor; skill sayfasından içeriklere geçiş; dashboard verileri.
- **Erişilebilirlik:** `@axe-core/playwright` ile her public sayfada ciddi/kritik ihlal olmamalı.
- **Performans:** Lighthouse CI (`@lhci/cli`) bütçeleri: Performance ≥ 90, Accessibility ≥ 95, Best Practices ≥ 95, SEO ≥ 95 (mobil), LCP < 2.5s, CLS < 0.1.
- **Görsel regresyon:** Playwright screenshot karşılaştırması kritik sayfalar için (opsiyonel, bana sor).
- Kapsam eşiği: `lib/**` için satır kapsamı ≥ %85, genel ≥ %70 (CI'da zorunlu).
- `package.json` script'leri: `test`, `test:unit`, `test:integration`, `test:e2e`, `test:coverage`, `typecheck`, `lint`, `format`, `format:check`, `db:migrate`, `db:seed`, `db:reset`.

**3.2 Kod kalitesi**

- Prettier (+ `prettier-plugin-tailwindcss`), ESLint kurallarının sıkılaştırılması (`@typescript-eslint/no-explicit-any` en azından yeni kod için hata), Husky + lint-staged (pre-commit: lint+format; commit-msg: commitlint ile Conventional Commits).
- `.nvmrc`, `package.json` `engines`, `package.json` adını `demircucu.com`/`demircucu-web` olarak düzelt (bana sor).
- `prisma/migrations` oluşturulması: mevcut production şeması için **baseline migration** (`prisma migrate diff --from-empty --to-schema-datamodel ... --script` + `prisma migrate resolve --applied`). Production'a dokunmadan önce adımları bana sun ve onay al.
- `prisma/seed.ts`: geliştirme/test için örnek veri (admin kullanıcı profili, örnek proje/deneyim/blog, tag ağacı).

**3.3 CI (GitHub Actions)**

- `.github/workflows/ci.yml` (PR ve `main` push):
  - `npm ci` (cache), `lint`, `format:check`, `typecheck`, `prisma validate` + `prisma format --check`, migration drift kontrolü (`prisma migrate diff --exit-code`)
  - unit testler + coverage raporu (artifact + PR yorumu)
  - integration testler (Postgres service container)
  - `next build`
  - Playwright E2E (build edilmiş uygulamaya karşı; rapor ve trace artifact olarak)
  - Lighthouse CI
  - Job'lar paralel, `concurrency` ile eski çalıştırmalar iptal.
- `.github/workflows/codeql.yml` (JavaScript/TypeScript), `dependency-review` (PR), `gitleaks` secret taraması.
- `.github/dependabot.yml` (npm ve github-actions, haftalık, gruplanmış).
- `.github/pull_request_template.md`, issue şablonları, `CODEOWNERS`.

**3.4 CD**

- Vercel preview deployment'ları PR'larda; production `main`'den.
- Migration'lar için ayrı workflow: `main`'e merge sonrası korumalı `production` environment (manuel onay) ile `prisma migrate deploy`. Build sırasında migration çalıştırılmamalı.
- Vercel Cron (`vercel.json`): GitHub sync ve analytics agregasyonu.
- Release: `release-please` ile otomatik CHANGELOG ve sürüm etiketleri (opsiyonel, bana sor).
- Branch protection önerilerini (zorunlu status check'ler, review) dokümante et; GitHub ayarlarını ben yapacağım.

---

### Görev 4 — Tasarım Denetimi ve Profesyonel Standartlara Uyum

**Amaç:** Sitedeki tüm sayfalar tek tek incelensin; tasarım hataları, mantıksızlıklar, gereksiz kısımlar ve eksikler tespit edilsin. Ardından tasarım, uluslararası profesyonel kişisel web sitesi/portföy standartlarına uygun şekilde yeniden düzenlensin.

**4.1 Denetim (önce rapor, sonra uygulama)**

- Her sayfayı (Ana Sayfa, Hakkımda, Deneyim liste/detay, Proje liste/detay, Blog liste/detay, İletişim, Giriş, Kayıt, Profil, Beğeniler, 404, tüm admin sayfaları) masaüstü (1440), tablet (768) ve mobil (375) genişliklerde Playwright ile ekran görüntüsü alarak incele.
- Her sayfa için bulguları şu başlıklarla bir denetim raporu (`docs/design-audit.md`) olarak hazırla: görsel hiyerarşi, tipografi ölçeği, boşluk ritmi, renk kontrastı (WCAG 2.2 AA), tutarlılık, içerik tekrarları, boş durumlar (empty states), yükleme/hata durumları, mobil davranış, erişilebilirlik (klavye, focus, ARIA, alt metinler), gereksiz/anlamsız öğeler. Bölüm 2.3'teki maddeleri de dahil et.
- Raporu ve önerdiğin tasarım yönünü (renk paleti, tipografi, bileşen dili, sayfa yapısı değişiklikleri) uygulamaya başlamadan önce bana sun ve onay al.

**4.2 Hedef standartlar (referans: sade, içerik odaklı mühendis portföyleri)**

- Tasarım dili: bol beyaz alan, net tipografik hiyerarşi, sınırlı ve tutarlı renk kullanımı (mevcut violet–cyan gradyanın her başlık/buton/ikon kutusunda tekrarlanmasını azalt; tek vurgu rengi + nötrler), tutarlı 4/8 px boşluk sistemi, tasarım token'ları (`globals.css` içinde CSS değişkenleri).
- Light/Dark tema desteği (`next-themes` zaten kurulu), sistem tercihini izle, tema geçişinde FOUC olmasın.
- Ana sayfa: kim olduğu, ne yaptığı ve odak alanları ilk ekranda net; tekrar eden "Bilgisayar Mühendisi" metinleri giderilsin; öne çıkan projeler (görsel/önizleme ile), kısa deneyim özeti/zaman çizelgesi, öne çıkan skill'ler, en yeni yazılar (tarihe göre), net CTA'lar (CV indir, iletişim, GitHub, LinkedIn).
- CV/Özgeçmiş: indirilebilir PDF (medya kütüphanesinden seçilebilir, admin ayarlarında) — bana sor.
- Deneyim: şirket logoları, rol, tarih aralığı + süre ("1 ay"), konum, kısa başarı maddeleri, skill chip'leri; dikey zaman çizelgesi.
- Proje kartları ve detayları: Görev 1'deki yapı; kapak/önizleme görseli (README'nin ilk görseli veya admin seçimi), aspect-ratio sabit.
- Blog: kapak görseli, tarih, okuma süresi, etiketler, okuma ilerleme çubuğu, içindekiler, önceki/sonraki yazı, paylaşım linkleri; görüntülenme sayacı gerçek veriyle çalışsın.
- Footer: ikonlu ve etiketli sosyal linkler (ham URL değil), eksik "Deneyim" linki, fallback e-posta uydurması kaldırılsın.
- Boş durumlar, `loading.tsx` skeleton'ları, `error.tsx`, özelleştirilmiş `not-found.tsx` (her iki dilde).
- Animasyonlar ölçülü; `prefers-reduced-motion` desteklensin.
- Admin paneli: mobil navigasyon (Sheet), tutarlı tablo/form düzeni, kaydedilmemiş değişiklik uyarısı, tüm metinler i18n.
- SEO: sayfa bazlı `generateMetadata`, `alternates.languages` (hreflang), OpenGraph/Twitter kartları, `opengraph-image.tsx` ile dinamik OG görselleri, `sitemap.ts`, `robots.ts`, JSON-LD (`Person`, `WebSite`, `BlogPosting`, `SoftwareSourceCode`, `BreadcrumbList`), canonical URL'ler.
- Tüm hardcoded metinler i18n'e taşınsın; tarih ve sayı biçimlendirme locale'e uygun tek yardımcıdan.

**4.3 İçerik notları (bana raporla, içeriği kendin değiştirme)**

- Tatum proje kaydındaki prompt kalıntısı ve bozuk link.
- About bio'daki yazım/ifade sorunları ("Makina Öğrenimi", "Sporuc", "Turkiye", tekrar eden cümleler), skill listesi ile bio arasındaki tutarsızlıklar (bio'da C++/PHP/Prisma var, listede yok).
- Deneyimde "Vestel Mobility" / "Vestel Mobilite" tutarsızlığı, eksik logo; içerik eksikleri.
- Bu düzeltmeleri admin panelden yapabileceğim şekilde listele.

---

### Görev 5 — Profesyonel README

- Emoji kullanılmayacak.
- İçerik: proje adı ve tek cümlelik tanım; canlı site linki; ekran görüntüleri (light/dark, `docs/screenshots/` altında, repo içinde göreli yol ile); özellikler; mimari genel bakış (Mermaid diyagramı: Next.js, Supabase Auth/Storage, PostgreSQL/Prisma, GitHub API, Vercel Cron, analytics akışı); teknoloji yığını tablosu; dizin yapısı; kurulum (gereksinimler, `.env.example` açıklamalı değişken tablosu, lokal Supabase/Postgres, migration ve seed); geliştirme komutları; GitHub senkronizasyonu nasıl çalışır; skill/tag sistemi; analytics ve gizlilik yaklaşımı; test stratejisi ve komutları; CI/CD akışı; deployment; güvenlik notları ve güvenlik açığı bildirimi (`SECURITY.md`); katkı (`CONTRIBUTING.md`); lisans.
- Shields.io rozetleri (CI durumu, lisans, Node sürümü) kullanılabilir; emoji içermesinler.
- Ek dosyalar: `CONTRIBUTING.md`, `SECURITY.md`, `CHANGELOG.md`, `LICENSE` (lisans türünü bana sor), `.env.example`.

---

### Görev 6 — Görsel Yükleme ve Performans Sorunları

- Kırık/görünmeyen görselleri tespit et: Playwright ile tüm sayfalarda `img` elementlerini tara (`naturalWidth === 0`, 4xx/5xx yanıtlar), DB'deki tüm görsel URL'lerini (Project.logo, images, BlogPost.coverImage, Experience.logo/images, SiteSettings.aboutPhoto/faviconUrl, HTML içerikteki `<img>`) kontrol eden bir script (`scripts/check-media.ts`) yaz ve raporla.
- `next/image`'a geçiş: tüm `<img>` kullanımları (`about`, proje logosu, medya kütüphanesi, image-upload önizleme) `next/image` ile, doğru `sizes`, `width/height` veya `fill` + aspect-ratio kapsayıcı, LCP görseline `priority`, diğerlerine lazy loading, `placeholder="blur"`.
- `next.config.ts` `images`: `remotePatterns` (Supabase storage path'i ile sınırlandırılmış, `raw.githubusercontent.com`, `avatars.githubusercontent.com`, badge kaynakları gerekiyorsa), `formats: ["image/avif","image/webp"]`, uygun `deviceSizes`/`imageSizes`, `minimumCacheTTL`.
- Upload pipeline: `sharp` ile maksimum boyut (örn. 2560 px), EXIF temizleme (gizlilik), WebP/AVIF üretimi, `width/height/blurDataURL` kaydı; Supabase Storage'a `cacheControl: "31536000"` ve içerik-hash'li dosya adları (immutable cache).
- Rich text içerikteki görseller: render sırasında `width/height`, `loading="lazy"`, `decoding="async"` eklensin; editörde görsel ekleme medya kütüphanesinden seçim ile yapılsın (şu an `window.prompt` ile URL isteniyor).
- Rendering stratejisi: header'daki kullanıcı oturumu kontrolünün tüm sayfaları dinamik yapması (Bölüm 2.2) giderilsin; public sayfalar statik/ISR + `cacheTag` ile etiket bazlı revalidation; `getSiteSettings` cache'lensin.
- Client bundle: sayfaları server component'e dönüştür, framer-motion'u yalnızca gerekli yerlerde ve `LazyMotion`/`m` ile kullan; `@next/bundle-analyzer` ile önce/sonra raporu.
- Font: `next/font` Geist kullanımı korunsun, `display: swap`, yalnızca gereken subset'ler (Türkçe karakterler için `latin-ext`).
- Ölçüm: değişiklik öncesi ve sonrası Lighthouse (mobil) ve Core Web Vitals değerlerini tablo halinde raporla.

---

### Görev 7 — Kullanıcı Giriş Sistemi ve Güvenlik Denetimi

- Bölüm 2.1'deki tüm maddeleri (S1–S12) doğrula, her biri için: durum (doğrulandı/yanlış alarm), etki, uygulanan çözüm, test. Sonuçları `docs/security-review.md` olarak raporla.
- Auth akışı (Supabase SSR resmi kalıplarına göre):
  - `proxy.ts`: next-intl + Supabase oturum yenileme birleşik; korunan rotalar (`/[locale]/admin/**`, `/[locale]/profile/**`) proxy seviyesinde de kontrol edilsin, nihai yetki kontrolü yine sunucu tarafında (layout + her action) yapılsın.
  - Sunucu tarafında yalnızca `supabase.auth.getUser()` (veya güncel önerilen `getClaims()`) ile doğrulama; `getSession()` verisine güvenme.
  - `/[locale]/auth/callback` route'u (e-posta doğrulama, şifre sıfırlama, OAuth için `exchangeCodeForSession`).
  - Şifremi unuttum + şifre sıfırlama sayfası; e-posta doğrulama bekleniyor ekranı.
  - Kayıt: zod ile e-posta/ad/parola doğrulaması (min. 8–12 karakter, Supabase parola politikasıyla uyumlu), profil oluşturma için güvenilir mekanizma (DB trigger `on auth.users insert` veya ilk girişte idempotent upsert — önerini sor), yetim kayıt oluşmaması.
  - Login hata mesajları hesap varlığını sızdırmasın; rate limit; başarısız deneme sonrası gecikme.
  - Çıkış locale'e uygun yönlendirsin.
  - Kayıt herkese açık mı kalsın? Kayıt yalnızca yorum/beğeni için var; tamamen kapatma, OAuth (GitHub/Google) ile değiştirme veya açık bırakma seçeneklerini bana sor.
- Admin yetkisi tek bir `requireAdmin()` yardımcısında (`lib/auth/guards.ts`), `server-only`, tüm admin action/route'lar bunu kullansın (şu an 3 farklı kopyası var).
- CSRF: server action'ların Origin kontrolü Next tarafından yapılır; route handler'lar (`/api/upload`, `/api/track`, webhook, cron) için Origin/secret/imza kontrolü.
- Güvenlik header'ları ve CSP (nonce tabanlı veya `strict-dynamic`; Next 16 dokümanına göre), Mermaid/shiki/pdf.js worker'ı ile uyumlu olduğu test edilsin.
- Bağımlılık taraması (`npm audit`), secret taraması (gitleaks) ve sonuçların raporu.
- Supabase panelinde yapılması gereken ayarları (RLS, Auth URL allowlist, e-posta şablonları, parola politikası, leaked password protection, rate limit ayarları) adım adım bana listele; bunları ben yapacağım.

---

### Görev 8 — Admin Dashboard ve Analitik

**Amaç:** Dashboard şu an tamamen sahte/sabit veri gösteriyor (`app/[locale]/admin/page.tsx`). Bloglar, projeler, deneyimler, skill sayfaları ve sitenin geri kalanının görüntülenme istatistikleri doğru ve eksiksiz şekilde gösterilsin; bir öğeye tıklandığında o veriye ait detaylı analiz ekranı açılsın.

**8.1 Veri toplama (gizlilik odaklı, cookie'siz, KVKK/GDPR uyumlu)**

- Yaklaşım seçenekleri: (a) kendi barındırdığımız, Postgres tabanlı olay kaydı (önerilen; dashboard ile tam entegrasyon), (b) Vercel Web Analytics / Plausible / Umami + API ile çekme. Önerini gerekçeleriyle sun ve bana sor.
- (a) için model önerisi:
  - `PageView`: `id, createdAt, path, locale, entityType (HOME|PROJECT|BLOG|EXPERIENCE|SKILL|PAGE), entityId?, referrerHost?, utmSource?, utmMedium?, utmCampaign?, country?` (Vercel `x-vercel-ip-country` header'ı), `deviceType` (UA'dan), `browser`, `os`, `visitorHash` (günlük dönen salt + IP + UA'nın SHA-256'sı; ham IP saklanmaz), `sessionId`, `isBot Boolean`.
  - Opsiyonel `Engagement`: `pageViewId, durationMs, scrollDepth` (sayfa kapanırken `navigator.sendBeacon`).
  - `DailyStat`: `date, entityType, entityId, views, uniqueVisitors` (cron ile günlük agregasyon; ham olaylar için saklama süresi örn. 13 ay — bana sor).
- Toplama: istemcide küçük bir `<Analytics />` client component'i route değişimlerinde `POST /api/track` (veya `sendBeacon`) gönderir; sunucu, zod ile doğrular, bot filtrelemesi yapar (`isbot`), admin oturumlarını ve prefetch isteklerini sayma dışı bırakır, aynı ziyaretçinin aynı içeriği 30 dakika içinde tekrar görüntülemesini tekilleştirir, `after()` ile yanıtı geciktirmeden yazar, rate limit uygular.
- `BlogPost.viewCount` gerçek veriden beslensin (agregasyon ile güncellenen önbellek alan olarak kalabilir); `incrementViewCount` public action'ı kaldırılsın.
- Do Not Track / Global Privacy Control başlıklarına saygı (bana sor). Gizlilik politikası sayfası gerekip gerekmediğini sor.

**8.2 Dashboard (`/admin`)**

- Tarih aralığı seçici (bugün, 7 gün, 30 gün, 90 gün, 12 ay, özel) ve önceki dönemle karşılaştırma (yüzde değişim gerçek hesaplanmış olmalı).
- KPI kartları: toplam görüntülenme, tekil ziyaretçi, ortalama oturum süresi (engagement varsa), yayımlanmış içerik sayıları (proje/blog/deneyim/skill), toplam yorum, toplam beğeni, okunmamış mesaj, son GitHub senkron durumu.
- Grafikler (`recharts` veya mevcut tasarım sistemine uygun bir kütüphane; seçimini bana sor): görüntülenme zaman serisi, içerik türüne göre dağılım, en çok görüntülenen içerikler (tür sekmeli), en çok ilgi gören skill'ler, referrer kaynakları, ülkeler, cihaz/tarayıcı, dil (tr/en) dağılımı.
- Son aktiviteler: son mesajlar (gerçek veri, okunmamış işaretli, tıklanınca mesaja gider), son yorumlar (moderasyon linki), son senkronizasyon logları.
- Her kart/satır tıklanabilir.

**8.3 Detay analiz ekranları**

- `/admin/analytics` (genel), `/admin/analytics/[entityType]/[id]` (örn. bir blog yazısı, proje, deneyim, skill), `/admin/analytics/pages?path=` (statik sayfalar).
- İçerik: seçili aralıkta zaman serisi, tekil ziyaretçi, referrer'lar, ülke, cihaz, dil, ortalama okuma süresi ve scroll derinliği (blog için), beğeni/yorum ilişkisi (blog), GitHub tıklamaları ve canlı site tıklamaları (proje için outbound link olayları — `OutboundClick` olayı ekle), içeriğin skill'leri ve skill sayfasından gelen trafik, önceki dönemle karşılaştırma, CSV dışa aktarma.
- Sorgular performanslı olmalı: uygun indeksler (`(entityType, entityId, createdAt)`, `(createdAt)`, `(path, createdAt)`), uzun aralıklarda `DailyStat` kullanımı, dashboard verisi için kısa süreli cache.

**8.4 Test**

- Toplama endpoint'i (bot, admin, tekrar, rate limit, geçersiz payload), agregasyon doğruluğu (bilinen fixture verisiyle beklenen sayılar), dashboard yetkilendirmesi, grafik bileşenlerinin boş/dolu durumları.

---

## 4. Uygulama Sırası (Fazlar)

| Faz | İçerik                                                                                                                                | Bağımlılık |
| --- | ------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| 0   | Keşif: repoyu çalıştır, Next 16 dokümanlarını oku, Bölüm 2'deki bulguları doğrula, ek bulguları raporla, çalışma planını bana onaylat | —          |
| 1   | Test altyapısı, Prettier/ESLint/Husky, `.env.example`, baseline migration planı (onaylı), seed                                        | 0          |
| 2   | Güvenlik ve auth (Görev 7)                                                                                                            | 1          |
| 3   | Veri modeli genişletmeleri ve migration'lar (Görev 1.1, 2.1, 8.1 modelleri birlikte planlansın)                                       | 2          |
| 4   | Tag/skill sistemi (Görev 2) + tag migration script'i                                                                                  | 3          |
| 5   | GitHub entegrasyonu, README pipeline, medya mirror, PDF (Görev 1)                                                                     | 4          |
| 6   | Görsel ve performans (Görev 6)                                                                                                        | 5          |
| 7   | Analitik ve dashboard (Görev 8)                                                                                                       | 3          |
| 8   | Tasarım denetimi raporu → onay → uygulama (Görev 4)                                                                                   | 5, 6, 7    |
| 9   | CI/CD tamamlanması, E2E/Lighthouse/a11y kapılarının sıkılaştırılması (Görev 3)                                                        | tümü       |
| 10  | README ve repo dokümantasyonu (Görev 5), son rapor                                                                                    | tümü       |

Her fazın sonunda: değişiklik özeti, test sonuçları, ekran görüntüleri (UI değişikliklerinde), açık sorular.

---

## 5. Danışma Noktaları (bu konularda karar vermeden önce mutlaka bana sor)

1. Supabase RLS / tablo yetkileri için uygulanacak yöntem (S1) ve production'da çalıştırılacak SQL.
2. Baseline migration ve production veritabanına uygulanacak her migration/veri taşıma script'i (yedek + dry-run çıktısı ile).
3. Hangi GitHub repolarının sitede gösterileceği; yeni repoların varsayılan durumu (draft/yayında); fork/archived politikası.
4. Mevcut manuel projelerin GitHub kayıtlarıyla eşleştirilmesi ve çakışan projelerin (demircucu.com / Personal Portfolio; Neural Network Basics / NN from Scratch) birleştirilmesi veya gizlenmesi.
5. GitHub açıklamalarının ve README'lerin Türkçe karşılıkları (manuel override / otomatik çeviri / orijinal dil).
6. GitHub PAT, webhook secret, cron secret oluşturulması (bunları ben oluşturacağım; hangi izinlerin gerektiğini yaz).
7. Mermaid için istemci tarafı render mı, sync sırasında SVG'ye önceden render mı.
8. PDF ve görsel mirror boyut limitleri, Supabase Storage kotası.
9. Skill taksonomisi: kategori listesi, ağaç yapısı, `isSkill = false` olacak topic'ler, GitHub dillerinin skill kaynağı olup olmayacağı, eşleşmeyen topic'lerin otomatik mi manuel mi işleneceği.
10. Analitik yaklaşımı (kendi sistemimiz / üçüncü parti), veri saklama süresi, DNT/GPC davranışı, gizlilik politikası sayfası.
11. Rate limit altyapısı (Upstash / Postgres), CAPTCHA (Turnstile) kullanımı.
12. Kullanıcı kaydının geleceği (açık / kapalı / OAuth).
13. Tasarım yönü: renk paleti, tipografi, light/dark, ana sayfa yapısı, yüzdelik skill barlarının kaldırılması, CV indirme özelliği.
14. Grafik kütüphanesi seçimi ve eklenecek her yeni büyük bağımlılık.
15. Hosting planı (Vercel Hobby/Pro) ve cron sıklığı.
16. Lisans türü ve `package.json` paket adı.
17. Herhangi bir içerik kaydının silinmesi veya değiştirilmesi.
18. Bu dokümanda belirtilen bir yaklaşımın Next.js 16 / Prisma 7 / Supabase güncel dokümanlarıyla çeliştiğini görürsen: çelişkiyi açıkla ve önerini sun.

---

## 6. Tamamlanma Tanımı (Definition of Done)

- Tüm görevlerin kabul kriterleri karşılanmış, `lint`, `typecheck`, tüm test katmanları, `build` ve Lighthouse bütçeleri CI'da yeşil.
- `docs/` altında: `design-audit.md`, `security-review.md`, `architecture.md` (veri modeli ve akış diyagramları), `github-sync.md`, `analytics.md`, `performance-report.md` (önce/sonra).
- Sitede iki dilde hardcoded metin, kırık görsel, konsol hatası ve hydration uyarısı yok.
- README profesyonel, emojisiz ve güncel.
- Son raporda: yapılan her şeyin özeti, benim yapmam gereken manuel adımlar (Supabase panel ayarları, GitHub secret'ları, Vercel env değişkenleri, branch protection, GitHub topic düzeltmeleri, içerik düzeltmeleri) ve gelecekte yapılabilecek iyileştirmeler.
