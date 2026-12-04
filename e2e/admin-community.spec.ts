import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { ADMIN_STATE } from "./helpers/admin-session";
import { adminClient, sql } from "./helpers/supabase";

/**
 * Admin screens of the community phase (3d): user management (ban, role, audit trail), the
 * review queue with approval and the revision diff, the notification centre and the audit log.
 * Each test creates its own user and posts, so it never touches other specs' fixtures.
 */
test.use({ storageState: ADMIN_STATE });

async function throwawayUser() {
  const email = `e2e-member-${randomUUID().slice(0, 8)}@example.test`;
  const { data, error } = await adminClient().auth.admin.createUser({
    email,
    password: "E2e-Member-Pass-1",
    email_confirm: true,
    user_metadata: { name: "E2E Member" },
  });
  if (error || !data.user) throw error ?? new Error("could not create a user");
  const username = `member.${data.user.id.slice(0, 6)}`;
  await sql(
    `UPDATE public."Profile" SET username = $2, "usernameConfirmedAt" = now(), "onboardingCompletedAt" = now() WHERE id = $1`,
    [data.user.id, username],
  );
  return { id: data.user.id, email, username };
}

const doc = (text: string) =>
  JSON.stringify({
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text }] }],
  });

test("an admin finds a user, bans and unbans them, changes the role, and sees it in the audit log", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const user = await throwawayUser();
  await page.goto(`/tr/admin/users?q=${user.username}`);
  const table = page.getByTestId("users-table");
  await expect(table).toContainText(user.email);
  await table.getByRole("link", { name: "E2E Member" }).click();
  await expect(page).toHaveURL(new RegExp(`/tr/admin/users/${user.id}$`));

  await page.getByLabel("Kalıcı").check();
  await page.getByLabel("Gerekçe (zorunlu)").fill("E2E testi için ban");
  await page.getByRole("button", { name: "Banla", exact: true }).click();
  await expect(page.locator("main").getByText("Banlı").first()).toBeVisible();
  await page.getByRole("button", { name: "Banı kaldır" }).click();
  await expect(page.getByRole("button", { name: "Banla", exact: true })).toBeVisible();

  await page.locator("#user-role").selectOption("MODERATOR");
  await page.getByRole("button", { name: "Rolü değiştir" }).click();
  await expect(page.getByText("Rol değiştirildi.").first()).toBeVisible();

  await page.goto(`/tr/admin/audit?targetId=${user.id}`);
  const audit = page.getByTestId("audit-table");
  await expect(audit).toContainText("user.banned");
  await expect(audit).toContainText("user.unbanned");
  await expect(audit).toContainText("user.role_changed");
});

test("an admin approves a submitted post and reviews a revision as a diff", async ({ page }) => {
  test.setTimeout(90_000);
  const user = await throwawayUser();
  const slug = `e2e-review-${randomUUID().slice(0, 8)}`;
  const postId = `e2e-${randomUUID().slice(0, 12)}`;
  await sql(
    `INSERT INTO public."BlogPost" (id, slug, kind, language, status, "titleTr", "excerptTr", "contentTr", "contentJson", "authorId", "submittedAt", "updatedAt")
     VALUES ($1, $2, 'COMMUNITY', 'TR', 'PENDING_REVIEW', 'İncelenecek yazı', 'Kısa özet', '<p>İlk metin.</p>', $3::jsonb, $4, now(), now())`,
    [postId, slug, doc("İlk metin."), user.id],
  );

  await page.goto("/tr/admin/blog/review");
  await page.getByTestId("review-queue").getByRole("link", { name: "İncelenecek yazı" }).click();
  await expect(page).toHaveURL(new RegExp(`/tr/admin/blog/review/${postId}$`));
  const actions = page.getByTestId("review-actions");
  // A rejection needs a reason.
  await expect(actions.getByRole("button", { name: "Reddet" })).toBeDisabled();
  await actions.getByRole("button", { name: "Onayla" }).click();
  await expect(page.locator("main").getByText("Yayında").first()).toBeVisible();
  await expect(actions.getByRole("button", { name: "Yayından kaldır" })).toBeVisible();

  // The public page shows the approved post.
  const response = await page.goto(`/tr/blog/${slug}`);
  expect(response?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1, name: "İncelenecek yazı" })).toBeVisible();

  // A revision of the published post: the review shows what changed.
  await sql(
    `INSERT INTO public."BlogPostRevision" (id, "postId", number, "authorId", status, title, excerpt, "contentJson", "contentHtml", "submittedAt", "updatedAt")
     VALUES ($1, $2, 1, $3, 'PENDING_REVIEW', 'İncelenecek yazı (güncel)', 'Kısa özet', $4::jsonb, '<p>Güncel metin.</p>', now(), now())`,
    [`rev-${postId}`, postId, user.id, doc("Güncel metin.")],
  );
  await page.goto(`/tr/admin/blog/review/${postId}`);
  const diff = page.getByTestId("review-diff");
  await expect(diff.locator("ins").first()).toBeVisible();
  await expect(diff.locator("del").first()).toBeVisible();
  await expect(diff).toContainText("Güncel");
  await page.getByLabel("Yazara not").fill("Lütfen kaynak ekleyin.");
  await page.getByTestId("review-actions").getByRole("button", { name: "Değişiklik iste" }).click();
  await expect(page.getByText("Lütfen kaynak ekleyin.").first()).toBeVisible();
});

test("the notification centre: bell, list, preferences, channels and deliveries", async ({
  page,
}) => {
  await page.goto("/tr/admin/notifications");
  await expect(page.getByTestId("notification-bell").first()).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Bildirim bölümleri" })).toBeVisible();

  await page.getByRole("link", { name: "Tercihler" }).click();
  const cell = page.getByRole("checkbox", { name: "Yeni yorum: E-posta" });
  const before = await cell.isChecked();
  await cell.setChecked(!before);
  await expect(page.getByText("Tercih kaydedildi.").first()).toBeVisible();
  await page.reload();
  await expect(page.getByRole("checkbox", { name: "Yeni yorum: E-posta" })).toBeChecked({
    checked: !before,
  });
  await page.getByRole("checkbox", { name: "Yeni yorum: E-posta" }).setChecked(before);

  await page.getByRole("link", { name: "Kanallar" }).click();
  await expect(page.getByRole("heading", { name: "SMS", level: 2 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "WhatsApp", level: 2 })).toBeVisible();
  await expect(page.getByRole("button", { name: "Aç" }).first()).toBeDisabled();

  await page.getByRole("link", { name: "Teslim kayıtları" }).click();
  await expect(page).toHaveURL(/\/tr\/admin\/notifications\/deliveries$/);
});

test("comments and messages are searched on the server", async ({ page }) => {
  await page.goto("/tr/admin/comments?q=zzz-no-such-comment");
  await expect(page.getByText("Eşleşen yorum yok.")).toBeVisible();
  await page.goto("/tr/admin/contacts?q=zzz-no-such-message");
  await expect(page.getByText("Eşleşen mesaj yok.")).toBeVisible();
});
