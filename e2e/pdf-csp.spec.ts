import { expect, test, type Page } from "@playwright/test";
import { seedGithubProject } from "./helpers/github-project";
import { ICC_PDF } from "./helpers/icc-pdf";

/**
 * pdf.js WebAssembly under the CSP (phase 9; design audit console finding): a PDF with an ICC
 * colour space makes the worker compile its colour-management module. Only the worker script's
 * response allows `'wasm-unsafe-eval'`; no page does, and the viewer works without any CSP or
 * WebAssembly error on the document page and in the project page's Documents tab.
 */

function watchWasm(page: Page): string[] {
  const messages: string[] = [];
  page.on("console", (message) => {
    if (/WebAssembly|Content Security Policy|Refused to/i.test(message.text())) {
      messages.push(message.text());
    }
  });
  return messages;
}

const scriptSrc = (policy: string | undefined) => /script-src ([^;]*)/.exec(policy ?? "")?.[1];

test("the pdf.js worker may compile WebAssembly; pages may not", async ({ request }) => {
  const worker = await request.get("/pdfjs/pdf.worker.min.mjs");
  expect(worker.status()).toBe(200);
  expect(scriptSrc(worker.headers()["content-security-policy"])).toContain("'wasm-unsafe-eval'");
  expect(scriptSrc(worker.headers()["content-security-policy"])).not.toMatch(/'unsafe-eval'/);

  const { slug, docId, cleanup } = await seedGithubProject(ICC_PDF);
  try {
    for (const path of [
      "/tr",
      "/en/projects",
      `/en/projects/${slug}`,
      `/en/projects/${slug}/docs/${docId}`,
      "/pdfjs/wasm/qcms_bg.wasm",
    ]) {
      const response = await request.get(path);
      expect(scriptSrc(response.headers()["content-security-policy"]), path).not.toContain(
        "wasm-unsafe-eval",
      );
    }
  } finally {
    await cleanup();
  }
});

test("an ICC-coloured PDF renders without CSP errors on the document page and in the tab", async ({
  page,
}) => {
  const { slug, docId, cleanup } = await seedGithubProject(ICC_PDF);
  const messages = watchWasm(page);
  try {
    await page.goto(`/en/projects/${slug}/docs/${docId}`);
    await expect(page.locator(".react-pdf__Page canvas")).toBeVisible({ timeout: 15_000 });
    await expect(page.locator(".react-pdf__Page__textContent")).toContainText("ICC colour");

    await page.goto(`/en/projects/${slug}`);
    await page.getByRole("tab", { name: /Documents/ }).click();
    await expect(page.locator(".react-pdf__Page canvas").filter({ visible: true })).toBeVisible({
      timeout: 15_000,
    });
    // Let the worker finish the page (colour conversion happens while it renders).
    await page.waitForLoadState("networkidle");
    expect(messages).toEqual([]);
  } finally {
    await cleanup();
  }
});

test("without the worker exception the same PDF trips the CSP (the check above is real)", async ({
  page,
}) => {
  const { slug, docId, cleanup } = await seedGithubProject(ICC_PDF);
  const messages = watchWasm(page);
  // Serve the worker with the site policy, as before this change.
  await page.route(/\/pdfjs\/pdf\.worker\.min\.mjs$/, async (route) => {
    const response = await route.fetch();
    const headers = { ...response.headers() };
    headers["content-security-policy"] = headers["content-security-policy"]!.replace(
      " 'wasm-unsafe-eval'",
      "",
    );
    await route.fulfill({ response, headers });
  });
  try {
    await page.goto(`/en/projects/${slug}/docs/${docId}`);
    await expect(page.locator(".react-pdf__Page canvas")).toBeVisible({ timeout: 15_000 });
    await expect.poll(() => messages.join("\n")).toMatch(/WebAssembly/);
  } finally {
    await cleanup();
  }
});
