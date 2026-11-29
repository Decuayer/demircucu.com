import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { sql } from "./helpers/supabase";

/**
 * Project list and detail (phase 9, design audit findings 7 and 8): every card has a cover (or
 * the initials placeholder) and a single link to the project, with the repository and live-site
 * icons as separate links; no "View project" link. Zero stars and forks are not shown, and a
 * single language is a line instead of a one-colour bar.
 */

test("project cards have a cover and one link to the project", async ({ page }) => {
  await page.goto("/tr/projects");
  // Found by its link: another spec renames the sample project's Turkish title.
  const card = page
    .getByTestId("project-card")
    .filter({ has: page.locator('a[href$="/projects/sample-project"]') });
  await expect(card).toHaveCount(1);
  await expect(card.getByTestId("project-cover")).toBeVisible();
  await expect(page.getByText("Projeyi Görüntüle")).toHaveCount(0);

  // One link to the project page; the GitHub icon opens the repository in a new tab.
  const links = card.getByRole("link");
  await expect(links.and(page.locator('[href$="/projects/sample-project"]'))).toHaveCount(1);
  const github = card.getByRole("link", { name: /^GitHub'da Gör: / });
  await expect(github).toHaveAttribute("target", "_blank");
  await expect(github).toHaveAttribute("href", "https://github.com/example/sample-project");

  // Zero stars are left out.
  await expect(card.getByText("Yıldız")).toHaveCount(0);

  // The whole card opens the project: a click on the cover lands on the detail page.
  // (A real mouse click: the stretched title link covers the card, which is the point.)
  const box = (await card.getByTestId("project-cover").boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page).toHaveURL(/\/tr\/projects\/sample-project$/);
});

test("a GitHub project without stars or forks and with one language shows neither", async ({
  page,
}) => {
  const slug = `e2e-one-language-${Date.now()}`;
  await sql(
    `INSERT INTO public."Project" (id, slug, source, "githubFullName", "githubDescription", "primaryLanguage",
       languages, stars, forks, published, "syncStatus", "updatedAt")
     VALUES (gen_random_uuid()::text, $1, 'GITHUB', 'Decuayer/one-language', 'One language', 'Swift',
       '{"Swift": 1000}', 0, 0, true, 'OK', now())`,
    [slug],
  );
  try {
    await page.goto(`/en/projects/${slug}`);
    await expect(page.getByRole("heading", { level: 1, name: "one-language" })).toBeVisible();
    const meta = page.getByTestId("project-meta").filter({ visible: true });
    await expect(meta).not.toContainText(/\b0 (stars?|forks?)\b/);
    await expect(meta.getByTestId("language-single")).toHaveText("Languages: Swift");
    await expect(meta.getByRole("img", { name: "Languages" })).toHaveCount(0);
  } finally {
    await sql(`DELETE FROM public."Project" WHERE slug = $1`, [slug]);
  }
});

for (const scheme of ["light", "dark"] as const) {
  test.describe(`${scheme} theme`, () => {
    test.use({ colorScheme: scheme });

    for (const width of [375, 1440]) {
      test(`the project list passes axe at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        for (const path of ["/tr/projects", "/en/projects", "/tr/projects/sample-project"]) {
          await page.goto(path);
          await expect(page.locator("main h1").filter({ visible: true })).toHaveCount(1);
          const result = await new AxeBuilder({ page })
            .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa", "best-practice"])
            .analyze();
          expect(
            result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(", ")}`),
            `${path} (${scheme}, ${width}px)`,
          ).toEqual([]);
          expect(
            await page.evaluate(() => document.documentElement.scrollWidth),
          ).toBeLessThanOrEqual(width);
        }
      });
    }
  });
}
