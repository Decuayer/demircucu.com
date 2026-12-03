/**
 * Per-project timing of a Playwright run, from the JSON report CI writes
 * (test-results/e2e.json): tests, attempts (with retries), summed test time, and the time from
 * the project's first test start to its last test end. Projects run interleaved on the same
 * workers, so the spans overlap; the summed time shows each project's share of the work.
 * Prints a Markdown table and appends it to the GitHub Actions job summary.
 */
import { appendFileSync, existsSync, readFileSync } from "node:fs";

interface Result {
  duration: number;
  startTime: string;
  retry: number;
}
interface Test {
  projectName: string;
  results: Result[];
}
interface Spec {
  tests: Test[];
}
interface Suite {
  specs?: Spec[];
  suites?: Suite[];
}

const file = process.argv[2] ?? "test-results/e2e.json";
if (!existsSync(file)) {
  console.log(`no report at ${file}`);
  process.exit(0);
}
const report = JSON.parse(readFileSync(file, "utf8")) as {
  suites: Suite[];
  stats: { duration: number };
};

const byProject = new Map<
  string,
  { tests: number; attempts: number; sum: number; first: number; last: number }
>();
const walk = (suite: Suite) => {
  for (const spec of suite.specs ?? []) {
    for (const test of spec.tests) {
      const entry = byProject.get(test.projectName) ?? {
        tests: 0,
        attempts: 0,
        sum: 0,
        first: Infinity,
        last: 0,
      };
      entry.tests += 1;
      for (const result of test.results) {
        const start = Date.parse(result.startTime);
        entry.attempts += 1;
        entry.sum += result.duration;
        entry.first = Math.min(entry.first, start);
        entry.last = Math.max(entry.last, start + result.duration);
      }
      byProject.set(test.projectName, entry);
    }
  }
  for (const child of suite.suites ?? []) walk(child);
};
for (const suite of report.suites) walk(suite);

const s = (ms: number) => `${Math.round(ms / 1000)} s`;
const rows = [...byProject.entries()]
  .sort((a, b) => b[1].sum - a[1].sum)
  .map(
    ([name, e]) =>
      `| ${name || "(none)"} | ${e.tests} | ${e.attempts} | ${s(e.sum)} | ${s(e.last - e.first)} |`,
  );
const markdown = [
  `## E2E timing (wall clock ${s(report.stats.duration)})`,
  "",
  "| Project | Tests | Attempts | Summed test time | First start to last end |",
  "| --- | --- | --- | --- | --- |",
  ...rows,
  "",
].join("\n");
console.log(markdown);
const summary = process.env.GITHUB_STEP_SUMMARY;
if (summary) appendFileSync(summary, markdown);
