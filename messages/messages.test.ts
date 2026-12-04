import { describe, expect, it } from "vitest";
import tr from "./tr.json";
import en from "./en.json";

/** Every key path of a message tree ("auth.placeholders.email"), with the type of its value. */
function paths(tree: unknown, prefix = ""): string[] {
  if (Array.isArray(tree)) return tree.flatMap((item, index) => paths(item, `${prefix}[${index}]`));
  if (tree !== null && typeof tree === "object") {
    return Object.entries(tree).flatMap(([key, value]) =>
      paths(value, prefix ? `${prefix}.${key}` : key),
    );
  }
  return [`${prefix}:${typeof tree}`];
}

/** ICU arguments of a message: {min}, {count, plural, …}. */
function argumentsOf(message: string): string[] {
  return [...message.matchAll(/\{\s*([A-Za-z_]\w*)\s*[,}]/g)].map((match) => match[1] ?? "").sort();
}

function leaves(tree: unknown, prefix = ""): [string, string][] {
  if (typeof tree === "string") return [[prefix, tree]];
  if (tree !== null && typeof tree === "object") {
    return Object.entries(tree).flatMap(([key, value]) =>
      leaves(value, prefix ? `${prefix}.${key}` : key),
    );
  }
  return [];
}

describe("messages", () => {
  it("tr.json and en.json have the same keys", () => {
    const trPaths = new Set(paths(tr));
    const enPaths = new Set(paths(en));
    expect([...trPaths].filter((path) => !enPaths.has(path))).toEqual([]);
    expect([...enPaths].filter((path) => !trPaths.has(path))).toEqual([]);
  });

  it("uses the same message arguments in both languages", () => {
    const english = new Map(leaves(en));
    const mismatched = leaves(tr).filter(
      ([key, message]) =>
        JSON.stringify(argumentsOf(message)) !==
        JSON.stringify(argumentsOf(english.get(key) ?? "")),
    );
    expect(mismatched.map(([key]) => key)).toEqual([]);
  });

  it("has no empty messages", () => {
    const empty = [...leaves(tr), ...leaves(en)].filter(([, message]) => message.trim() === "");
    expect(empty).toEqual([]);
  });
});
