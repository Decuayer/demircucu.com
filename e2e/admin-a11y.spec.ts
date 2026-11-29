import { expect, test } from "@playwright/test";
import { expectAccessible } from "./helpers/a11y";
import { ADMIN_STATE } from "./helpers/admin-session";
import { sql } from "./helpers/supabase";

/**
 * Accessibility gate for the admin panel (phase 9): every admin page in both themes on a desktop,
 * and in the light theme on a phone, has no WCAG A/AA violation, including WCAG 2.2 target size
 * (e2e/helpers/a11y.ts). Runs in the admin project with the shared admin session.
 */

test.use({ storageState: ADMIN_STATE });

async function adminPaths(): Promise<string[]> {
  const [post] = await sql<{ id: string }>(
    `SELECT id FROM public."BlogPost" WHERE slug = 'hello-world'`,
  );
  const [project] = await sql<{ id: string }>(
    `SELECT id FROM public."Project" WHERE slug = 'sample-project'`,
  );
  const [experience] = await sql<{ id: string }>(
    `SELECT id FROM public."Experience" ORDER BY "startDate" DESC LIMIT 1`,
  );
  return [
    "/tr/admin",
    "/tr/admin/analytics",
    "/tr/admin/experiences",
    "/tr/admin/experiences/new",
    `/tr/admin/experiences/${experience!.id}/edit`,
    "/tr/admin/projects",
    `/tr/admin/projects/${project!.id}/edit`,
    "/tr/admin/blog",
    "/tr/admin/blog/new",
    `/tr/admin/blog/${post!.id}/edit`,
    "/tr/admin/tags",
    "/tr/admin/media",
    "/tr/admin/comments",
    "/tr/admin/contacts",
    "/tr/admin/settings",
    "/en/admin",
  ];
}

for (const [scheme, width] of [
  ["light", 1440],
  ["dark", 1440],
  ["light", 375],
] as const) {
  test.describe(`${scheme} theme, ${width}px`, () => {
    test.use({ colorScheme: scheme });

    test("admin pages pass the gate", async ({ page }, testInfo) => {
      // Sixteen admin pages, each rendered per request, with an axe run.
      test.setTimeout(180_000);
      await page.setViewportSize({ width, height: 900 });
      for (const path of await adminPaths()) {
        await page.goto(path);
        await expect(page.locator("main h1").filter({ visible: true }).first()).toBeVisible();
        await page.waitForLoadState("networkidle");
        await expectAccessible(page, testInfo, `${path} @ ${width}`);
      }
    });
  });
}
