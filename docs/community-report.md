# Son rapor: topluluk fazı (2026-12)

`docs/prompts/phase-2.md`'deki görevlerin (G1–G10) sonucu. Bütün değişiklikler küçük PR'larla
geldi (#67–#80); her biri lint, tip kontrolü, birim + entegrasyon testleri, coverage ratchet,
E2E (axe dahil), CodeQL ve build kapısından geçti. Durum 2026-12-05 itibarıyla.

## 1. Yapılanlar

| Faz | Konu                                                                                                                | PR       |
| --- | ------------------------------------------------------------------------------------------------------------------- | -------- |
| —   | Resend ile işlemsel e-posta (Supabase SMTP dahil)                                                                   | #67      |
| 1   | Şema: kimlik, topluluk blogu, medya sahipliği, kota, bildirim, audit log; kullanıcı adı backfill'i (prod + staging) | #68      |
| 2a  | İzin haritası, guard'lar, audit log servisi, request id                                                             | #69      |
| 2b  | Sosyal giriş, onboarding ve kullanıcı adı servisleri; sağlayıcı bayrakları                                          | #70, #71 |
| 2c  | Kullanıcı görselleri, SSRF koruması, kotalar, medya izolasyonu                                                      | #72      |
| 2d  | Topluluk yazısı yaşam döngüsü, revizyonlar, inceleme                                                                | #73      |
| 2e  | Kullanıcı yönetimi, yorum/mesaj arama, toplu işlemler                                                               | #74      |
| 2f  | Bildirim motoru: outbox, kanallar, tercihler, gece işi adımları                                                     | #75      |
| 3a  | Kayan dil switch'i, auth formlarında i18n ve form kalitesi                                                          | #76      |
| 3b  | Onboarding sayfası, profil ayarları, herkese açık ad                                                                | #77      |
| 3c  | Topluluk editörü, Yazılarım, public blog'da yazar ve filtreler                                                      | #78      |
| 3d  | Admin: kullanıcılar, inceleme kuyruğu + fark, moderasyon, bildirim merkezi, audit log                               | #79      |
| 4   | Kabul E2E'leri, axe, Lighthouse önce/sonra, performans düzeltmeleri, dokümanlar                                     | #80      |

## 2. Testler

- **Birim + entegrasyon:** 1699 test; coverage ratchet'i yükseldi (satır %92,4). İzin matrisi her
  admin okuma ve aksiyonunu dört rol + banlı admin için dener; IDOR, kota yarışı, SSRF, durum
  makinesi, outbox atomikliği, audit kayıtları ve sırların hiçbir yanıta/loga düşmediği testli.
- **E2E (Playwright):** 187 senaryo; kabul akışları:
  - e-posta ile kayıt → doğrulama → onboarding;
  - claim'siz oturum (sosyal girişteki gibi) → onboarding yönlendirmesi → devam;
  - yazı yazma → otomatik kaydetme → gönderme → admin onayı → `/blog`'da görünme;
  - yayındaki yazının revizyonu: onaylanana kadar canlı sürüm değişmiyor;
  - kota aşımı ve banlı kullanıcının aksiyonu çevrilmiş mesajla reddediliyor;
  - admin ban/ban kaldırma/rol → audit log'da görünme;
  - bildirim zili, tercih değişikliği, kanal ve teslim ekranları;
  - dil switch'i yolu, sorguyu ve hash'i koruyor;
  - auth sayfalarında iki dilde placeholder ve çevrilmiş hatalar.
- **Erişilebilirlik:** yeni bütün sayfalar axe kapısında (WCAG 2.2 AA; açık/koyu tema, 375 px;
  public sayfalar WebKit ve telefonlarda da). Sunucu logunda eksik mesaj ya da hydration uyarısı
  yok.
- **Lighthouse:** blog listesi ve yazı sayfalarında Core Web Vitals gerilemedi; JS ve HTML
  gerilemeleri ölçümde bulunup giderildi (`docs/performance-report.md` §6).

## 3. Dokümanlar

`docs/auth-setup.md` (sağlayıcılar, onboarding, profil, kullanıcı yönetimi),
`docs/community-blog.md` (akış, durum makinesi, limitler, ekranlar), `docs/notifications.md`
(mimari, olay kataloğu, kanal/sağlayıcı ekleme, ekranlar), `docs/audit-log.md` (şema, aksiyonlar,
görüntüleyici, saklama, KVKK), `.env.example`, `docs/manual-steps.md`.

## 4. Senin yapman gerekenler (öncelik sırasıyla)

1. **Kendi hesabınla onboarding'i tamamla:** prod'da giriş yapınca onboarding sayfası açılır;
   önerilen kullanıcı adını onayla (mevcut bütün kullanıcılar ilk girişte bunu görür).
2. **Cloudflare:** `resend._domainkey.demircucu.com` için iki TXT kaydından Resend'dekiyle
   eşleşmeyeni sil (DKIM doğrulaması belirsiz; bütün e-postaları etkiler).
3. **Vercel:** `RESEND_API_KEY` ve `EMAIL_FROM` yalnızca Production'da ve Sensitive mi, kontrol et.
4. **Resend:** açılma/tıklama takibini kapat; domain bölgesini doğrula (gizlilik metni İrlanda/AB
   diyor).
5. **Supabase:** "Allow manual linking"i aç (profildeki "bağla" düğmeleri bunsuz hata verir).
6. **Google girişi:** OAuth istemcisi + Supabase sağlayıcısı, sonra `AUTH_GOOGLE_ENABLED=true` ve
   redeploy; ardından aynı e-postalı hesapla otomatik bağlamayı bir kez dene.
7. **LinkedIn girişi:** "Sign In with LinkedIn using OpenID Connect" uygulaması + Supabase
   sağlayıcısı, sonra `AUTH_LINKEDIN_ENABLED=true` ve redeploy.
8. **Vercel:** `NOTIFICATION_SECRETS_KEY` (`openssl rand -base64 32`, Production, Sensitive);
   yalnızca SMS/WhatsApp ayarları için gerekli.
9. **(İsteğe bağlı) Twilio:** SMS/WhatsApp istersen hesap aç (yeni ücretli servis); WhatsApp için
   onaylı şablon; ayarlar `/admin/notifications/channels`'ta, test gönderiminden sonra açılır.

Adım adım ayrıntılar: `docs/manual-steps.md` ve `docs/auth-setup.md`.

## 5. Açık konular

- **Apple ile giriş** bayrakla kapalı (Apple Developer hesabı gerekir; `docs/auth-setup.md`).
- **Contract migration:** eski `Profile.avatar` ve `BlogPost.published` kolonları duruyor; veri
  silen bir değişiklik olduğu için ayrı PR'da senin onayınla yapılacak.
- **Saatlik bildirim özeti** yok: Vercel Hobby'de zamanlanmış işler günde bir; başarısız teslimler
  en geç ertesi gece yeniden denenir (admin elle de deneyebilir).
- **Kullanılmayan kullanıcı görselleri:** temizleme aracı admin onaylı çalışır, otomatik silme yok.
