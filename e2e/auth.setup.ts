import { expect, test as setup } from "@playwright/test";
import { ADMIN_STATE } from "./helpers/admin-session";
import { ADMIN, clearRateLimits } from "./helpers/supabase";

/** Signs the E2E admin in once and saves the session for the `admin` project. */
setup("sign in as the E2E admin", async ({ page }) => {
  await clearRateLimits();
  await page.goto("/tr/auth/login?next=%2Ftr%2Fadmin");
  await page.locator("main").getByLabel("E-posta").fill(ADMIN.email);
  await page.locator("main").getByLabel("Şifre").fill(ADMIN.password);
  await page.locator("main").getByRole("button", { name: "Giriş yap" }).click();
  await expect(page).toHaveURL(/\/tr\/admin$/);
  await page.context().storageState({ path: ADMIN_STATE });
});
