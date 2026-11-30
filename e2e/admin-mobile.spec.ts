import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { ADMIN_STATE } from "./helpers/admin-session";
import { waitForReady } from "./helpers/ready";

/** Admin on phones (phase 8): the sidebar becomes a menu in a sheet. */

/** An admin page with the shared admin session (e2e/auth.setup.ts); the URL check proves it. */
async function openAdmin(page: Page, path = "/tr/admin") {
  await page.goto(path);
  await expect(page).toHaveURL(new RegExp(`${path}$`));
}

test.describe("phone", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test("the menu button waits until the page is interactive", async ({ page, context }) => {
    // Scripts held back, as on a slow connection: a tap before then would open nothing.
    await context.route(/\/_next\/static\/chunks\/.*\.js/, async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 3_000));
      await route.continue();
    });
    await page.goto("/tr/admin", { waitUntil: "commit" });
    const menu = page.getByRole("button", { name: "Admin menüsü" });
    await expect(menu).toBeVisible({ timeout: 30_000 });
    await expect(menu).toBeDisabled();
    await expect(menu).toBeEnabled({ timeout: 30_000 });
    await menu.click();
    await expect(page.getByRole("dialog").getByRole("navigation")).toBeVisible();
  });

  test("the admin menu opens in a sheet, navigates and closes", async ({ page }) => {
    await openAdmin(page);
    await expect(page.getByTestId("admin-current-section")).toHaveText("Genel bakış");
    const menu = page.getByRole("button", { name: "Admin menüsü" });
    await expect(menu).toBeVisible();

    await menu.click();
    const sheet = page.getByRole("dialog");
    await expect(sheet.getByRole("navigation", { name: "Admin menüsü" })).toBeVisible();
    await sheet.getByRole("link", { name: "Projeler" }).click();
    await expect(page).toHaveURL(/\/tr\/admin\/projects$/);
    await expect(sheet).toBeHidden();
    await expect(page.getByTestId("admin-current-section")).toHaveText("Projeler");

    // Keyboard: Escape closes the sheet and focus returns to the button.
    await menu.click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toBeHidden();
    await expect(menu).toBeFocused();

    for (const path of ["/tr/admin", "/tr/admin/projects"]) {
      await page.goto(path);
      // Measured once the menu button is enabled and its fade-in has finished (a half-faded
      // button reads as low contrast).
      await expect(menu).toBeEnabled();
      await waitForReady(page);
      const result = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
        .analyze();
      expect(
        result.violations.map((v) => v.id),
        path,
      ).toEqual([]);
    }
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);
  });
});

test.use({ storageState: ADMIN_STATE });

test("on desktop the sidebar is shown and the mobile bar is not", async ({ page }) => {
  await openAdmin(page);
  await expect(page.getByRole("button", { name: "Admin menüsü" })).toBeHidden();
  await expect(page.getByRole("navigation", { name: "Admin menüsü" })).toBeVisible();
});
