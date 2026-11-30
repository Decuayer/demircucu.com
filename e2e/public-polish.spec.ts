import AxeBuilder from "@axe-core/playwright";
import { waitForReady } from "./helpers/ready";
import { expect, test, type Page } from "@playwright/test";
import { sql } from "./helpers/supabase";

/**
 * Public details from the design audit (phase 9): the footer links the experience page, page
 * titles are not repeated in a pill above them, the About title is not the home hero again,
 * skill chip numbers are explained to screen readers, "most read" waits for a few posts, and
 * empty lists say so and offer the way back. Seed: three posts, no post or experience tagged
 * TypeScript.
 */

const header = (page: Page) => page.getByTestId("page-header").filter({ visible: true });
const empty = (page: Page) => page.getByTestId("empty-state").filter({ visible: true });

test("the footer links the experience page in both languages", async ({ page }) => {
  for (const [locale, label] of [
    ["tr", "Deneyimlerim"],
    ["en", "Experience"],
  ] as const) {
    await page.goto(`/${locale}`);
    const link = page.getByRole("contentinfo").getByRole("link", { name: label });
    await expect(link).toHaveAttribute("href", `/${locale}/experience`);
  }
  await page.getByRole("contentinfo").getByRole("link", { name: "Experience" }).click();
  await expect(page).toHaveURL(/\/en\/experience$/);
});

test("page titles stand alone and About is not the home hero again", async ({ page }) => {
  for (const path of ["/tr/projects", "/tr/blog", "/tr/experience", "/tr/skills", "/tr/contact"]) {
    await page.goto(path);
    await expect(header(page).locator("h1"), path).toBeVisible();
    await expect(header(page).locator('[data-slot="badge"]'), path).toHaveCount(0);
  }
  await page.goto("/tr/about");
  await expect(header(page).locator("h1")).toHaveText("Hakkımda");
  await expect(header(page).locator("p")).toContainText("Bilgisayar Mühendisi");
  await expect(header(page).locator("h1")).not.toContainText("Merhaba");
});

test("skill chip numbers are explained to screen readers", async ({ page }) => {
  await page.goto("/tr/skills");
  const python = page.getByRole("link", { name: /^Python \(/ }).first();
  // The number is a total of distinct content: "Python (3 içerikte kullanıldı: 1 proje,
  // 2 deneyim)", never "Python 3".
  const usage = /\d+ içerikte kullanıldı: \d+ (proje|deneyim|yazı)(, \d+ (proje|deneyim|yazı))*/;
  await expect(python).toHaveAccessibleName(new RegExp(`^Python \\(${usage.source}\\)$`));
  await expect(python).toHaveAttribute("title", new RegExp(`^${usage.source}$`));
});

test("'most read' appears only once there are a few posts", async ({ page }) => {
  await page.goto("/tr/blog");
  const cards = await page.locator("main").getByRole("heading", { level: 2 }).count();
  const tabs = page.getByRole("tab", { name: "En Çok Okunanlar" });
  if (cards < 4) {
    await expect(tabs).toHaveCount(0);
    await expect(page.getByTestId("post-list")).toBeVisible();
  } else {
    await expect(tabs).toBeVisible();
  }
});

test("empty lists say so and offer the way back", async ({ page }) => {
  // Blog and experience filtered by a tag nothing uses.
  for (const [path, list] of [
    ["/tr/blog?tag=typescript", "/tr/blog"],
    ["/tr/experience?skill=typescript", "/tr/experience"],
  ] as const) {
    await page.goto(path);
    await expect(empty(page), path).toContainText("bulunamadı");
    await empty(page).getByRole("link", { name: "Filtreyi kaldır" }).click();
    await expect(page).toHaveURL(new RegExp(`${list}$`));
    await expect(empty(page)).toHaveCount(0);
  }

  // Projects: a search that matches nothing.
  await page.goto("/tr/projects?q=zzzz-yok");
  await expect(empty(page)).toContainText("Proje bulunamadı");
  await expect(page.getByTestId("project-card")).toHaveCount(0);
  await empty(page).getByRole("link", { name: "Filtreleri temizle" }).click();
  await expect(page).toHaveURL(/\/tr\/projects$/);
  await expect(page.getByTestId("project-card").first()).toBeVisible();

  // Skills: the search box.
  await page.goto("/tr/skills");
  await page.getByRole("searchbox", { name: "Yetenek ara" }).fill("zzzz");
  await expect(empty(page)).toContainText("“zzzz” ile eşleşen yetenek bulunamadı.");
  await empty(page).getByRole("button", { name: "Aramayı temizle" }).click();
  await expect(page.getByRole("searchbox", { name: "Yetenek ara" })).toHaveValue("");
  await expect(page.getByRole("link", { name: /^Python/ }).first()).toBeVisible();
});

test("a skill with no content says so and links all skills", async ({ page }) => {
  const slug = `e2e-empty-${Date.now()}`;
  await sql(
    `INSERT INTO public."Tag" (id, slug, name, "isSkill", "updatedAt")
     VALUES (gen_random_uuid()::text, $1, 'Boş Yetenek', true, now())`,
    [slug],
  );
  try {
    await page.goto(`/tr/skills/${slug}`);
    await expect(page.getByRole("heading", { level: 1, name: "Boş Yetenek" })).toBeVisible();
    await expect(empty(page)).toContainText("Henüz içerik yok");
    await empty(page).getByRole("link", { name: "Tüm yetenekler" }).click();
    await expect(page).toHaveURL(/\/tr\/skills$/);
  } finally {
    await sql(`DELETE FROM public."Tag" WHERE slug = $1`, [slug]);
  }
});

for (const scheme of ["light", "dark"] as const) {
  test.describe(`${scheme} theme`, () => {
    test.use({ colorScheme: scheme });

    test("headers and empty states pass axe", async ({ page }) => {
      for (const path of [
        "/tr/about",
        "/en/blog",
        "/tr/blog?tag=typescript",
        "/en/projects?q=zzzz-none",
        "/tr/skills",
      ]) {
        await page.goto(path);
        await expect(page.locator("main h1").filter({ visible: true })).toHaveCount(1);
        await waitForReady(page);
        const result = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa", "best-practice"])
          .analyze();
        expect(
          result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(", ")}`),
          `${path} (${scheme})`,
        ).toEqual([]);
      }
    });
  });
}
