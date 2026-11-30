import { expect, test, type BrowserContext } from "@playwright/test";

/**
 * Controls that need JavaScript are disabled until the page is interactive (phase 9,
 * lib/react/use-hydrated.ts). With the scripts held back the page is already visible: a form
 * submitted then would fall back to a GET that puts its fields in the address bar, and a click on
 * "copy link" would be lost without a sign.
 */

const HOLD_MS = 3_000;

/** Holds every script chunk back, as on a slow connection. */
async function holdScripts(context: BrowserContext) {
  await context.route(/\/_next\/static\/chunks\/.*\.js/, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, HOLD_MS));
    await route.continue();
  });
}

test("the contact form cannot be used before it is interactive, and never leaks into the URL", async ({
  page,
  context,
}) => {
  await holdScripts(context);
  await page.goto("/tr/contact", { waitUntil: "commit" });
  const main = page.locator("main");
  const name = main.getByLabel("Ad Soyad");
  const send = main.getByRole("button", { name: "Mesaj Gönder" });
  await expect(name).toBeVisible();
  await expect(name).toBeDisabled();
  await expect(send).toBeDisabled();
  await expect(main.locator("fieldset[data-ready]")).toHaveAttribute("aria-busy", "true");

  // Enter in a disabled form submits nothing (the address stays clean).
  await name.press("Enter").catch(() => {});
  expect(new URL(page.url()).search).toBe("");

  // Interactive: the fields open up and the form works as usual.
  await expect(name).toBeEnabled({ timeout: 30_000 });
  await name.fill("Deneme Kişi");
  await expect(send).toBeEnabled();
  expect(new URL(page.url()).search).toBe("");
});

test("copy link waits until the page is interactive", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await holdScripts(context);
  await page.goto("/tr/blog/typography-sample", { waitUntil: "commit" });
  const copy = page.getByRole("button", { name: "Linki kopyala" }).first();
  await expect(copy).toBeVisible();
  await expect(copy).toBeDisabled();
  // The share links themselves work without JavaScript.
  await expect(page.getByRole("link", { name: "X üzerinde paylaş" }).first()).toHaveAttribute(
    "href",
    /^https:\/\/x\.com\/intent\/post\?/,
  );
  await expect(copy).toBeEnabled({ timeout: 30_000 });
});
