/**
 * Which part of the suite a run covers (CI sets E2E_SCOPE). "pr": Chromium and the admin
 * project, with the admin accessibility matrix reduced to one pass; WebKit, the phone projects
 * and the full matrices run on main, nightly and on pull requests labelled `full-e2e` or touching
 * risky files (.github/workflows/ci.yml). Anything else, including local runs, is the full suite.
 */
export const PR_SCOPE = process.env.E2E_SCOPE === "pr";
