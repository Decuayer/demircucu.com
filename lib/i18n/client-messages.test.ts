// @vitest-environment node
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import tr from "@/messages/tr.json";
import { pickMessages, PUBLIC_CLIENT_NAMESPACES } from "./client-messages";

const ROOT = process.cwd();
/** Areas whose layouts provide all messages (components/i18n/full-messages.tsx). */
const FULL_MESSAGE_AREAS = [
  "app/[locale]/admin",
  "app/[locale]/profile",
  "app/[locale]/onboarding",
  "components/admin",
  "components/profile",
  "components/community",
];

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [relative(ROOT, path)] : [];
  });
}

/**
 * Every module that calls the hook: client components, and shared components without the
 * directive that client components import (they run in the browser then).
 */
const clientFiles = ["app", "components", "lib"]
  .flatMap((dir) => files(join(ROOT, dir)))
  .filter((file) => /useTranslations\(/.test(readFileSync(join(ROOT, file), "utf8")));

describe("client messages", () => {
  it("components outside the full-message areas use only the namespaces the root layout sends", () => {
    const missing = clientFiles
      .filter((file) => !FULL_MESSAGE_AREAS.some((area) => file.startsWith(area)))
      .flatMap((file) =>
        [...readFileSync(join(ROOT, file), "utf8").matchAll(/useTranslations\(\s*"([a-zA-Z]+)/g)]
          .map((match) => match[1] ?? "")
          .filter((namespace) => !PUBLIC_CLIENT_NAMESPACES.some((known) => known === namespace))
          .map((namespace) => `${file}: ${namespace}`),
      );
    expect(missing).toEqual([]);
  });

  it("no client component reads every namespace at once", () => {
    const unscoped = clientFiles.filter((file) =>
      /useTranslations\(\s*\)/.test(readFileSync(join(ROOT, file), "utf8")),
    );
    expect(unscoped).toEqual([]);
  });

  it("picks the listed namespaces only", () => {
    const picked = pickMessages(tr, ["nav", "blog"]);
    expect(Object.keys(picked)).toEqual(["nav", "blog"]);
    expect(Object.keys(pickMessages(tr, PUBLIC_CLIENT_NAMESPACES))).toHaveLength(
      PUBLIC_CLIENT_NAMESPACES.length,
    );
  });
});
