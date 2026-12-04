import { describe, expect, it } from "vitest";
import tr from "@/messages/tr.json";
import en from "@/messages/en.json";
import { ACTION_ERROR_CODES } from "./result";

describe("action error codes", () => {
  it("has a message in both languages for every code", () => {
    for (const code of ACTION_ERROR_CODES) {
      expect(tr.errors, code).toHaveProperty(code);
      expect(en.errors, code).toHaveProperty(code);
    }
  });
});
