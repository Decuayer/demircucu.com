import { expect, test, type Page } from "@playwright/test";
import { clearRateLimits, sql } from "./helpers/supabase";
import { COMMUNITY_POST, WRITER } from "./fixtures/community";

/**
 * Community blog (G3), the reader's and the writer's side: bylines with the public name only,
 * the source and author filters, the language of a single-language post, and a writer who
 * drafts, autosaves and submits a post; someone else's post is a 404 in the editor.
 */

async function signInAsWriter(page: Page, next: string) {
  await clearRateLimits();
  await page.goto(`/tr/auth/login?next=${encodeURIComponent(next)}`);
  await page.locator("main").getByLabel("E-posta").fill(WRITER.email);
  await page.locator("main").getByLabel("Şifre").fill(WRITER.password);
  await page.locator("main").getByRole("button", { name: "Giriş yap" }).click();
  await expect(page).toHaveURL(new RegExp(`${next}$`));
}

test("community posts show their author and language, and filter by source and author", async ({
  page,
}) => {
  await page.goto("/en/blog");
  const card = page
    .locator("[data-testid=post-list], main")
    .getByRole("heading", { name: COMMUNITY_POST.title });
  await expect(card).toBeVisible();
  const main = page.locator("main");
  await expect(main).toContainText("@e2e.writer");
  await expect(main).not.toContainText(WRITER.name);

  await main
    .getByRole("navigation", { name: "Post source" })
    .getByRole("link", { name: "Community" })
    .click();
  await expect(page).toHaveURL(/\/en\/blog\?from=community$/);
  // Only community posts: the owner's seeded post is gone, the fixture is there (other specs
  // may publish more community posts in parallel).
  const [owner] = await sql<{ titleEn: string }>(
    `SELECT "titleEn" FROM public."BlogPost" WHERE slug = 'hello-world'`,
  );
  await expect(main.getByRole("heading", { name: owner!.titleEn })).toHaveCount(0);
  await expect(main.getByRole("heading", { name: COMMUNITY_POST.title })).toBeVisible();

  await main.getByRole("link", { name: "@e2e.writer", exact: true }).first().click();
  await expect(page).toHaveURL(/\/en\/blog\?author=e2e\.writer$/);
  await expect(page.getByTestId("author-filter")).toHaveText("Written by @e2e.writer");

  await main
    .getByRole("navigation", { name: "Post source" })
    .getByRole("link", { name: "Demir's posts" })
    .click();
  await expect(main.getByRole("heading", { name: COMMUNITY_POST.title })).toHaveCount(0);

  // On the Turkish page the English post is marked as English and canonical points to /en.
  await page.goto(`/tr/blog/${COMMUNITY_POST.slug}`);
  // The static shell and the viewer-aware version may both be in the DOM for a moment.
  await expect(page.getByTestId("written-in").first()).toHaveText("Bu yazı İngilizce yazıldı.");
  await expect(page.locator("#post-content").first()).toHaveAttribute("lang", "en");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    "href",
    new RegExp(`/en/blog/${COMMUNITY_POST.slug}$`),
  );
  const jsonLd = await page.locator('script[type="application/ld+json"]').first().textContent();
  expect(jsonLd).toContain('"name":"@e2e.writer"');
  expect(jsonLd).not.toContain(WRITER.name);
});

test("a writer drafts, autosaves and submits a post; others' posts stay closed", async ({
  page,
}) => {
  test.setTimeout(90_000);
  // A fresh writer state: tour not seen, no posts of earlier runs, no quota used today.
  await sql(`UPDATE public."Profile" SET "editorTourCompletedAt" = NULL WHERE email = $1`, [
    WRITER.email,
  ]);
  await sql(
    `DELETE FROM public."BlogPost" WHERE id <> 'e2e-community-post'
       AND "authorId" = (SELECT id FROM public."Profile" WHERE email = $1)`,
    [WRITER.email],
  );
  await sql(
    `DELETE FROM public."UsageCounter" WHERE "userId" = (SELECT id FROM public."Profile" WHERE email = $1)`,
    [WRITER.email],
  );
  await signInAsWriter(page, "/tr/profile/posts/new");

  // The first visit opens the tour; skipping it marks it done.
  const tour = page.getByTestId("editor-tour");
  await expect(tour).toBeVisible();
  await tour.getByRole("button", { name: "Turu atla" }).click();
  await expect(tour).toBeHidden();

  await page.getByLabel("Başlık", { exact: true }).fill("Topluluktan ilk yazım");
  await page.getByLabel("Özet").fill("Bir üyenin ilk yazısı.");
  await page.getByRole("textbox", { name: "İçerik" }).click();
  await page.keyboard.type("Merhaba, bu benim ilk yazım.");
  await expect(page.getByRole("status").filter({ hasText: "kaydedildi" })).toBeVisible({
    timeout: 30_000,
  });
  await expect(page).toHaveURL(/\/tr\/profile\/posts\/[a-z0-9]+$/);

  const checklist = page.getByTestId("writer-checklist");
  await expect(checklist).toContainText("Başlık var");
  await page.getByRole("button", { name: "İncelemeye gönder" }).click();
  await expect(page).toHaveURL(/\/tr\/profile\/posts$/);
  const list = page.getByTestId("my-posts");
  await expect(list).toContainText("Topluluktan ilk yazım");
  await expect(list).toContainText("İncelemede");

  // The tour does not come back.
  await page.goto("/tr/profile/posts/new");
  await expect(page.getByLabel("Başlık", { exact: true })).toBeVisible();
  await expect(page.getByTestId("editor-tour")).toBeHidden();

  // Someone else's post is not found.
  const [owner] = await sql<{ id: string }>(
    `SELECT id FROM public."BlogPost" WHERE slug = 'hello-world'`,
  );
  // Streamed inside the profile layout: the 404 page with a 200 status and noindex (soft 404).
  await page.goto(`/tr/profile/posts/${owner!.id}`);
  await expect(page.getByRole("heading", { name: "Sayfa bulunamadı" })).toBeVisible();
  await expect(page.getByLabel("Başlık", { exact: true })).toHaveCount(0);
});
