import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { ADMIN, clearRateLimits, deleteMail, linkFromMail } from "./helpers/supabase";

test.describe.configure({ mode: "serial" });

test.beforeEach(async () => {
  await clearRateLimits();
});

test("anonymous visitors are sent to login and back", async ({ page }) => {
  await page.goto("/tr/admin");
  await expect(page).toHaveURL(/\/tr\/auth\/login\?next=%2Ftr%2Fadmin/);
  await page.locator("main").getByLabel("E-posta").fill(ADMIN.email);
  await page.locator("main").getByLabel("Şifre").fill(ADMIN.password);
  await page.locator("main").getByRole("button", { name: "Giriş yap" }).click();
  await expect(page).toHaveURL(/\/tr\/admin$/);
});

test("wrong credentials give one generic message", async ({ page }) => {
  await page.goto("/en/auth/login");
  for (const email of [ADMIN.email, `nobody-${randomUUID()}@example.test`]) {
    await page.locator("main").getByLabel("Email").fill(email);
    await page.locator("main").getByLabel("Password").fill("Wrong-Password-1");
    await page.locator("main").getByRole("button", { name: "Sign in" }).click();
    await expect(page.locator("main").getByRole("alert")).toHaveText(
      "Incorrect email or password.",
    );
  }
});

test("open redirects through ?next are ignored", async ({ page }) => {
  await page.goto("/en/auth/login?next=https://evil.test/en");
  await page.locator("main").getByLabel("Email").fill(ADMIN.email);
  await page.locator("main").getByLabel("Password").fill(ADMIN.password);
  await page.locator("main").getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/localhost:\d+\/en$/);
});

test("register, verify e-mail, then reset the password", async ({ page }) => {
  await deleteMail();
  const email = `e2e-${randomUUID()}@example.test`;

  await page.goto("/en/auth/register");
  await page.locator("main").getByLabel("Full name").fill("E2E User");
  await page.locator("main").getByLabel("Email").fill(email);
  await page.locator("main").getByLabel("Password", { exact: true }).fill("short");
  await page.locator("main").getByLabel("Confirm password").fill("short");
  await page.locator("main").getByRole("button", { name: "Sign up" }).click();
  await expect(page.getByText("Password must be at least 10 characters.")).toBeVisible();

  await page.locator("main").getByLabel("Password", { exact: true }).fill("E2e-User-Pass-1");
  await page.locator("main").getByLabel("Confirm password").fill("E2e-User-Pass-1");
  await page.locator("main").getByRole("button", { name: "Sign up" }).click();
  await expect(page).toHaveURL(/\/en\/auth\/check-email$/);
  await expect(page.locator("main").getByLabel("Email")).toHaveValue(email);

  // Unconfirmed accounts cannot sign in yet.
  await page.goto("/en/auth/login");
  await page.locator("main").getByLabel("Email").fill(email);
  await page.locator("main").getByLabel("Password").fill("E2e-User-Pass-1");
  await page.locator("main").getByRole("button", { name: "Sign in" }).click();
  await expect(page.locator("main").getByRole("alert")).toContainText("not verified");

  await page.goto(await linkFromMail(email, "type=email"));
  await expect(page).toHaveURL(/\/en\/auth\/confirmed$/);
  await expect(page.getByRole("heading", { name: "Email verified" })).toBeVisible();

  // Forgot password -> e-mailed link -> recovery session -> new password.
  await page.context().clearCookies();
  await deleteMail();
  await page.goto("/en/auth/forgot-password");
  await page.locator("main").getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.locator("main").getByRole("status")).toContainText("If an account exists");

  await page.goto(await linkFromMail(email, "type=recovery"));
  await expect(page).toHaveURL(/\/en\/auth\/reset-password$/);
  await page.locator("main").getByLabel("New password").fill("E2e-User-Pass-2");
  await page.locator("main").getByLabel("Confirm password").fill("E2e-User-Pass-2");
  await page.getByRole("button", { name: "Save password" }).click();
  // A new account finishes onboarding first, then continues where it was going.
  await expect(page).toHaveURL(/\/en\/onboarding\?next=%2Fen$/);
  await expect(page.locator("main").getByRole("textbox", { name: "Full name" })).toHaveValue(
    "E2E User",
  );
  const username = `e2e.${randomUUID().slice(0, 8)}`;
  await page.locator("main").getByRole("textbox", { name: "Username" }).fill(username);
  await expect(page.locator("main").getByRole("status")).toHaveText("Available.");
  await page
    .locator("main")
    .getByRole("radio", { name: /Username/ })
    .check();
  await page.locator("main").getByRole("button", { name: "Save and continue" }).click();
  await expect(page).toHaveURL(/\/en$/);
  // The public name follows the choice.
  await page.goto("/en/profile");
  await expect(page.getByTestId("profile-display-name")).toHaveText(`@${username}`);

  await page.context().clearCookies();
  await page.goto("/en/auth/login");
  await page.locator("main").getByLabel("Email").fill(email);
  await page.locator("main").getByLabel("Password").fill("E2e-User-Pass-2");
  await page.locator("main").getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/en$/);
  await expect(page.getByRole("button", { name: "Profile" })).toBeVisible();
});

test("invalid callback links land on login with a message", async ({ page }) => {
  await page.goto("/tr/auth/callback?token_hash=bogus&type=recovery&next=/tr/auth/reset-password");
  await expect(page).toHaveURL(/\/tr\/auth\/login\?error=callback$/);
  await expect(page.locator("main").getByRole("alert")).toBeVisible();
});

for (const [locale, texts] of [
  [
    "tr",
    {
      email: "E-posta",
      password: "Şifre",
      submit: "Giriş yap",
      error: "E-posta veya şifre hatalı.",
    },
  ],
  [
    "en",
    {
      email: "Email",
      password: "Password",
      submit: "Sign in",
      error: "Incorrect email or password.",
    },
  ],
] as const) {
  test(`${locale}: auth pages have placeholders and translated errors`, async ({ page }) => {
    for (const path of ["/auth/login", "/auth/register", "/auth/forgot-password"]) {
      await page.goto(`/${locale}${path}`);
      const inputs = page.locator("main input:not([type=hidden])");
      const count = await inputs.count();
      expect(count, path).toBeGreaterThan(0);
      for (let i = 0; i < count; i++) {
        await expect(inputs.nth(i), `${path} #${i}`).toHaveAttribute("placeholder", /\S/);
      }
    }
    await page.goto(`/${locale}/auth/login`);
    await page.locator("main").getByLabel(texts.email).fill("nobody@example.test");
    await page.locator("main").getByLabel(texts.password).fill("Wrong-Password-1");
    await page.locator("main").getByRole("button", { name: texts.submit }).click();
    await expect(page.locator("main").getByRole("alert")).toHaveText(texts.error);
  });
}

test("social sign-in buttons follow the runtime flags on login and register", async ({ page }) => {
  // The build had every flag off (scripts/e2e-build.ts); the server has Google and LinkedIn on.
  for (const [locale, google, linkedin] of [
    ["tr", "Google ile devam et", "LinkedIn ile devam et"],
    ["en", "Continue with Google", "Continue with LinkedIn"],
  ] as const) {
    for (const path of ["/auth/login", "/auth/register"]) {
      await page.goto(`/${locale}${path}`);
      const main = page.locator("main");
      await expect(main.getByRole("button", { name: google }), path).toBeVisible();
      await expect(main.getByRole("button", { name: linkedin }), path).toBeVisible();
      await expect(main.getByRole("button", { name: /Apple/ }), path).toHaveCount(0);
    }
  }
});

test("short login and register addresses redirect to the auth pages", async ({ request }) => {
  for (const [from, to] of [
    ["/tr/login", "/tr/auth/login"],
    ["/en/register?next=%2Fen%2Fblog", "/en/auth/register?next=%2Fen%2Fblog"],
  ]) {
    const response = await request.get(from, { maxRedirects: 0 });
    expect(response.status(), from).toBe(308);
    expect(response.headers().location, from).toBe(to);
  }
});

test("a social button sends the browser to Supabase with our callback and next", async ({
  page,
}) => {
  await page.goto("/en/auth/login?next=%2Fen%2Fblog");
  const authorize = page.waitForRequest(/\/auth\/v1\/authorize\?/);
  await page.locator("main").getByRole("button", { name: "Continue with Google" }).click();
  const url = new URL((await authorize).url());
  expect(url.searchParams.get("provider")).toBe("google");
  const redirectTo = new URL(url.searchParams.get("redirect_to")!);
  expect(redirectTo.pathname).toBe("/en/auth/callback");
  expect(redirectTo.searchParams.get("next")).toBe("/en/blog");
});
