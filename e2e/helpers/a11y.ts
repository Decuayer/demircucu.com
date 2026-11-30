import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, type TestInfo } from "@playwright/test";
import { waitForReady } from "./ready";

/**
 * The accessibility gate (phase 9): WCAG 2.0, 2.1 and 2.2 A/AA fail the test; best-practice
 * findings are attached to the report only. WCAG 2.2's target-size rule (2.5.8: 24 px, or enough
 * space around a smaller target) is off by default in axe-core and is switched on here, and the
 * gate checks that it really ran.
 */
export const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

export async function expectAccessible(page: Page, testInfo: TestInfo, label: string) {
  // The interactive page is what is audited (forms are disabled until then; see waitForReady).
  await waitForReady(page);
  const result = await new AxeBuilder({ page })
    .withTags([...WCAG_TAGS, "best-practice"])
    .options({ rules: { "target-size": { enabled: true } } })
    .analyze();
  const isWcag = (tags: string[]) => tags.some((tag) => WCAG_TAGS.includes(tag));
  const describe = (v: (typeof result.violations)[number]) =>
    `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`;

  const advisory = result.violations.filter((v) => !isWcag(v.tags));
  if (advisory.length > 0) {
    testInfo.annotations.push({
      type: "a11y best-practice",
      description: `${label}: ${advisory.map(describe).join(" | ")}`,
    });
  }
  const ran = [
    ...result.passes,
    ...result.violations,
    ...result.incomplete,
    ...result.inapplicable,
  ];
  expect(
    ran.some((rule) => rule.id === "target-size"),
    `${label}: target-size ran`,
  ).toBe(true);
  expect(result.violations.filter((v) => isWcag(v.tags)).map(describe), label).toEqual([]);
}
