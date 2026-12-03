/**
 * Per-project timing of Playwright runs, from the JSON reports CI writes (one per shard):
 * tests, attempts (with retries), summed test time, and the failed tests. Projects run interleaved
 * on the same workers, so summed time shows each project's share of the work, not wall time.
 *
 *   npx tsx scripts/e2e-timing.ts [report.json ...]       (default test-results/e2e.json)
 *   npx tsx scripts/e2e-timing.ts --failures-only [...]   (only the failed tests, for issues)
 *
 * Prints Markdown and appends it to the GitHub Actions job summary when there is one.
 */
import { appendFileSync, existsSync, readFileSync } from "node:fs";

interface Result {
  duration: number;
  status: string;
}
interface Test {
  projectName: string;
  status: string;
  results: Result[];
}
interface Spec {
  title: string;
  file: string;
  line: number;
  tests: Test[];
}
interface Suite {
  specs?: Spec[];
  suites?: Suite[];
}
interface Report {
  suites: Suite[];
  stats: { duration: number };
}

const args = process.argv.slice(2);
const failuresOnly = args.includes("--failures-only");
const files = args.filter((arg) => !arg.startsWith("--"));
const reports: Report[] = (files.length > 0 ? files : ["test-results/e2e.json"])
  .filter((file) => existsSync(file))
  .map((file) => JSON.parse(readFileSync(file, "utf8")) as Report);

if (reports.length === 0) {
  console.log("no E2E report found");
  process.exit(0);
}

const byProject = new Map<string, { tests: number; attempts: number; sum: number }>();
const failures: string[] = [];

const walk = (suite: Suite) => {
  for (const spec of suite.specs ?? []) {
    for (const test of spec.tests) {
      const entry = byProject.get(test.projectName) ?? { tests: 0, attempts: 0, sum: 0 };
      entry.tests += 1;
      for (const result of test.results) {
        entry.attempts += 1;
        entry.sum += result.duration;
      }
      byProject.set(test.projectName, entry);
      // "unexpected": failed on every attempt; "flaky" passed on a retry and is not a failure.
      if (test.status === "unexpected") {
        failures.push(`- \`[${test.projectName}] ${spec.file}:${spec.line}\` ${spec.title}`);
      }
    }
  }
  for (const child of suite.suites ?? []) walk(child);
};
for (const report of reports) for (const suite of report.suites) walk(suite);

const s = (ms: number) => `${Math.round(ms / 1000)} s`;
const failureList = failures.length > 0 ? failures : ["- none"];

const markdown = failuresOnly
  ? ["### Failed tests", "", ...failureList, ""].join("\n")
  : [
      `## E2E timing (${reports.length} report${reports.length > 1 ? "s" : ""}, longest wall clock ${s(
        Math.max(...reports.map((report) => report.stats.duration)),
      )})`,
      "",
      "| Project | Tests | Attempts | Summed test time |",
      "| --- | --- | --- | --- |",
      ...[...byProject.entries()]
        .sort((a, b) => b[1].sum - a[1].sum)
        .map(([name, e]) => `| ${name || "(none)"} | ${e.tests} | ${e.attempts} | ${s(e.sum)} |`),
      "",
      "### Failed tests",
      "",
      ...failureList,
      "",
    ].join("\n");

console.log(markdown);
const summary = process.env.GITHUB_STEP_SUMMARY;
if (summary && !failuresOnly) appendFileSync(summary, markdown);
