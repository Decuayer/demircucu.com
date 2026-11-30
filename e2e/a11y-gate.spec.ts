import { expect, test } from "@playwright/test";
import { expectAccessible } from "./helpers/a11y";
import { sql } from "./helpers/supabase";

/**
 * Accessibility gate for public and account pages (phase 9): every page in both languages, both
 * themes, on a phone (375 px) and a desktop (1440 px), has no WCAG A/AA violation, including WCAG
 * 2.2 target size (e2e/helpers/a11y.ts). On the device projects (Pixel 7, iPhone 14) the device's
 * own viewport is used instead of the two widths.
 */

async function publicPaths(): Promise<string[]> {
  const [experience] = await sql<{ id: string }>(
    `SELECT id FROM public."Experience" WHERE published ORDER BY "startDate" DESC LIMIT 1`,
  );
  return [
    "",
    "/about",
    "/experience",
    `/experience/${experience!.id}`,
    "/projects",
    "/projects/sample-project",
    "/blog",
    "/blog/typography-sample",
    "/skills",
    "/skills/python",
    "/contact",
    "/privacy",
    "/bu-sayfa-yok",
  ];
}

const ACCOUNT_PATHS = ["/auth/login", "/auth/register", "/auth/forgot-password"];

for (const scheme of ["light", "dark"] as const) {
  test.describe(`${scheme} theme`, () => {
    test.use({ colorScheme: scheme });

    for (const locale of ["tr", "en"] as const) {
      test(`public and account pages pass the gate (${locale})`, async ({
        page,
        isMobile,
      }, testInfo) => {
        // About a minute per run of 32 pages × axe; more on WebKit.
        test.setTimeout(240_000);
        const widths = isMobile ? [null] : [375, 1440];
        const paths = [...(await publicPaths()), ...ACCOUNT_PATHS];
        for (const width of widths) {
          if (width) await page.setViewportSize({ width, height: 900 });
          for (const path of paths) {
            await page.goto(`/${locale}${path}`);
            // Streamed pages: let the content arrive before axe looks at it.
            await expect(page.locator("main h1").filter({ visible: true }).first()).toBeVisible();
            await expectAccessible(page, testInfo, `/${locale}${path} @ ${width ?? "device"}`);
          }
        }
      });
    }
  });
}
