## Özet

<!-- Ne değişti ve neden? Görev dokümanındaki faz/madde ve kullanıcı kararları. -->

## Manuel adımlar

<!-- Merge'den önce/sonra elle yapılacaklar (env değişkeni, Supabase/Vercel ayarı, migration). Yoksa "Yok". -->

## Kontrol listesi

- [ ] `npm run lint`, `npm run format:check`, `npm run typecheck`
- [ ] Davranış değişikliği testli (unit / integration / E2E)
- [ ] Son değişiklikten sonra `npm run test:coverage` ve `CI=1 npm run test:coverage` (docs/testing.md)
- [ ] Şema değişikliği varsa migration ve onay; prod migration için yedek + dry-run
- [ ] Belgeler güncel (`docs/progress.md` ve ilgili doküman)
- [ ] Secret veya kişisel veri yok
