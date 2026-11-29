import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { ADMIN, clearRateLimits } from "./helpers/supabase";

/**
 * Admin chrome (phase 9): on admin pages the site header keeps the logo, language, theme and
 * account menu, and replaces the site menu (and its phone sheet) with a link back to the site;
 * the admin sidebar or its phone menu is the only navigation. Admin and account texts follow the
 * page language.
 */

async function login(page: Page, next = "/tr/admin") {
  await clearRateLimits();
  await page.goto(`/tr/auth/login?next=${encodeURIComponent(next)}`);
  await page.locator("main").getByLabel("E-posta").fill(ADMIN.email);
  await page.locator("main").getByLabel("Şifre").fill(ADMIN.password);
  await page.locator("main").getByRole("button", { name: "Giriş Yap" }).click();
  await expect(page).toHaveURL(new RegExp(`${next}$`));
}

const banner = (page: Page) => page.getByRole("banner");

for (const [name, viewport] of [
  ["desktop", { width: 1440, height: 900 }],
  ["phone", { width: 375, height: 812 }],
] as const) {
  test(`the site menu gives way to a link back to the site (${name})`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await login(page);
    await expect(banner(page).getByRole("navigation", { name: "Ana gezinme" })).toHaveCount(0);
    await expect(banner(page).getByRole("button", { name: "Menüyü aç" })).toHaveCount(0);
    await expect(banner(page).getByRole("button", { name: "Switch to English" })).toBeVisible();
    const back = banner(page).getByTestId("back-to-site");
    await expect(back).toHaveText("Siteye dön");

    const result = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(result.violations.map((v) => v.id)).toEqual([]);

    await back.click();
    await expect(page).toHaveURL(/\/tr$/);
    // Back on the site: the site menu returns.
    if (name === "desktop") {
      await expect(banner(page).getByRole("navigation", { name: "Ana gezinme" })).toBeVisible();
    } else {
      await expect(banner(page).getByRole("button", { name: "Menüyü aç" })).toBeVisible();
    }
  });
}

test("admin and account pages follow the page language", async ({ page }) => {
  await login(page);
  await page.goto("/en/admin");
  await expect(
    page.locator("main").getByRole("heading", { level: 1, name: "Dashboard" }),
  ).toBeVisible();
  await expect(banner(page).getByTestId("back-to-site")).toHaveText("Back to site");

  await page.goto("/en/profile");
  await expect(page.locator("main")).toContainText("Account Information");
  await expect(page.locator("main")).not.toContainText("Hesap Bilgileri");

  await page.goto("/tr/admin");
  await expect(
    page.locator("main").getByRole("heading", { level: 1, name: "Genel bakış" }),
  ).toBeVisible();
});
