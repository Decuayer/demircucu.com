import { describe, expect, it } from "vitest";
import { escapeLike } from "./like";

describe("escapeLike", () => {
  it("escapes the LIKE wildcards and the escape character", () => {
    expect(escapeLike("50% off_now\\x")).toBe("50\\% off\\_now\\\\x");
    expect(escapeLike("plain text")).toBe("plain text");
  });
});
