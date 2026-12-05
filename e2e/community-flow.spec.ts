import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { expectAccessible } from "./helpers/a11y";
import { ADMIN_STATE } from "./helpers/admin-session";
import { createMember, signIn } from "./helpers/accounts";
import { sql } from "./helpers/supabase";

/**
 * Phase 4 acceptance flows across accounts: a member without the onboarding claim is sent to
 * onboarding; a member writes and submits a post, an admin approves it and it is on /blog; a
 * published post's revision leaves the live post alone until approved; a reached quota and a
 * ban are refused with translated messages. Each test uses its own accounts.
 */
test.use({ storageState: ADMIN_STATE });

test("a session without the onboarding claim lands on onboarding and continues afterwards", async ({
  browser,
}, testInfo) => {
  test.setTimeout(90_000);
  const member = await createMember({ onboarded: false });
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const page = await context.newPage();
  await signIn(page, member.email, "/tr/blog", /\/tr\/onboarding\?next=%2Ftr%2Fblog$/);
  await expect(page.getByRole("textbox", { name: "Kullanıcı adı" })).toHaveValue(member.username);
  await expectAccessible(page, testInfo, "/tr/onboarding");

  // Community actions are refused on the server until onboarding is done.
  await page.goto("/tr/blog/hello-world");
  await expect(page).toHaveURL(/\/tr\/onboarding\?next=%2Ftr%2Fblog%2Fhello-world$/);

  await expect(
    page.getByRole("status").filter({ hasText: "Şu anki" }).or(page.getByText("Kullanılabilir.")),
  ).toBeVisible();
  await page.getByRole("button", { name: "Kaydet ve devam et" }).click();
  await expect(page).toHaveURL(/\/tr\/blog\/hello-world$/);
  await context.close();
});

test("a member writes and submits a post, an admin approves it, and it is on /blog", async ({
  browser,
  page,
}) => {
  test.setTimeout(120_000);
  const member = await createMember({ onboarded: true });
  const title = `Uçtan uca yazı ${randomUUID().slice(0, 6)}`;
  const writer = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const writerPage = await writer.newPage();
  await sql(`UPDATE public."Profile" SET "editorTourCompletedAt" = now() WHERE id = $1`, [
    member.id,
  ]);
  await signIn(writerPage, member.email, "/tr/profile/posts/new");
  await writerPage.getByLabel("Başlık", { exact: true }).fill(title);
  await writerPage.getByLabel("Özet").fill("Uçtan uca test özeti.");
  await writerPage.getByRole("textbox", { name: "İçerik" }).click();
  await writerPage.keyboard.type("Uçtan uca test metni.");
  await writerPage.getByRole("button", { name: "İncelemeye gönder" }).click();
  await expect(writerPage).toHaveURL(/\/tr\/profile\/posts$/);
  await expect(writerPage.getByTestId("my-posts")).toContainText("İncelemede");

  // The admin approves from the queue.
  await page.goto("/tr/admin/blog/review");
  await page.getByTestId("review-queue").getByRole("link", { name: title }).click();
  await page.getByTestId("review-actions").getByRole("button", { name: "Onayla" }).click();
  await expect(
    page.getByTestId("review-actions").getByRole("button", { name: "Yayından kaldır" }),
  ).toBeVisible();

  // Public: in the community list with the member's name, and readable.
  await page.goto("/tr/blog?from=community");
  const link = page.locator("main").getByRole("link", { name: title });
  await expect(link).toBeVisible();
  await link.click();
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();

  // The author sees the published status.
  await writerPage.goto("/tr/profile/posts");
  await expect(writerPage.getByTestId("my-posts")).toContainText("Yayında");
  await writer.close();
});

test("a revision leaves the live post unchanged until it is approved", async ({ page }) => {
  test.setTimeout(90_000);
  const member = await createMember({ onboarded: true });
  const slug = `e2e-live-${randomUUID().slice(0, 8)}`;
  const postId = `e2e-${randomUUID().slice(0, 12)}`;
  const doc = (text: string) =>
    JSON.stringify({
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text }] }],
    });
  await sql(
    `INSERT INTO public."BlogPost" (id, slug, kind, language, status, published, "titleTr", "excerptTr", "contentTr", "contentJson", "authorId", "publishedAt", "updatedAt")
     VALUES ($1, $2, 'COMMUNITY', 'TR', 'PUBLISHED', true, 'Canlı başlık', 'Özet', '<p>Canlı metin.</p>', $3::jsonb, $4, now(), now())`,
    [postId, slug, doc("Canlı metin."), member.id],
  );
  await sql(
    `INSERT INTO public."BlogPostRevision" (id, "postId", number, "authorId", status, title, excerpt, "contentJson", "contentHtml", "submittedAt", "updatedAt")
     VALUES ($1, $2, 1, $3, 'PENDING_REVIEW', 'Revize başlık', 'Özet', $4::jsonb, '<p>Revize metin.</p>', now(), now())`,
    [`rev-${postId}`, postId, member.id, doc("Revize metin.")],
  );
  await page.goto(`/tr/blog/${slug}`);
  await expect(page.getByRole("heading", { level: 1, name: "Canlı başlık" })).toBeVisible();

  await page.goto(`/tr/admin/blog/review/${postId}`);
  await page.getByTestId("review-actions").getByRole("button", { name: "Onayla" }).click();
  await expect(page.getByText("Onaylandı.").first()).toBeVisible();

  await page.goto(`/tr/blog/${slug}`);
  await expect(page.getByRole("heading", { level: 1, name: "Revize başlık" })).toBeVisible();
  await expect(page.locator("#post-content").first()).toContainText("Revize metin.");
});

test("a reached daily quota and a ban are refused with translated messages", async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const member = await createMember({ onboarded: true });
  await sql(`UPDATE public."Profile" SET "editorTourCompletedAt" = now() WHERE id = $1`, [
    member.id,
  ]);
  // Today's submissions already at the limit (3).
  await sql(
    `INSERT INTO public."UsageCounter" ("userId", metric, value) VALUES ($1, 'POSTS_SUBMITTED', 3)
     ON CONFLICT ("userId", metric, day) DO UPDATE SET value = 3`,
    [member.id],
  );
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const page = await context.newPage();
  await signIn(page, member.email, "/tr/profile/posts/new");
  await page.getByLabel("Başlık", { exact: true }).fill("Sınırı aşan yazı");
  await page.getByLabel("Özet").fill("Özet");
  await page.getByRole("textbox", { name: "İçerik" }).click();
  await page.keyboard.type("Metin.");
  await page.getByRole("button", { name: "İncelemeye gönder" }).click();
  await expect(
    page.getByText("Bugünkü sınıra ulaştınız. Yarın yeniden deneyebilirsiniz.").first(),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/tr\/profile\/posts\/[a-z0-9]+$/);

  // Banned while signed in: the session token is still valid, the server refuses the action.
  await sql(`UPDATE public."Profile" SET "bannedAt" = now(), "banReason" = 'E2E' WHERE id = $1`, [
    member.id,
  ]);
  await page.goto("/tr/blog/hello-world");
  await page
    .getByRole("textbox", { name: "Yorumunuzu yazın..." })
    .or(page.locator("textarea[name=content]"))
    .first()
    .fill("Banlıyken yorum");
  await page.getByRole("button", { name: /Yorum/ }).first().click();
  await expect(
    page.getByText("Hesabınız askıya alındığı için bu işlem yapılamıyor.").first(),
  ).toBeVisible();
  await context.close();
});
