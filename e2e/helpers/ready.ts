import { expect, type Page } from "@playwright/test";

/**
 * Waits until the page's forms are interactive (components/ready-fieldset.tsx). Until then they
 * are disabled on purpose and dimmed; axe does not treat a field disabled by its fieldset as
 * inactive, so audits wait for this first, and for the transitions that follow (a button fading
 * from its disabled opacity would be measured half-way).
 */
export async function waitForReady(page: Page) {
  await expect(page.locator('fieldset[data-ready="false"]')).toHaveCount(0, { timeout: 15_000 });
  await page.waitForFunction(
    () => document.getAnimations().every((animation) => animation.playState !== "running"),
    undefined,
    { timeout: 15_000 },
  );
}
