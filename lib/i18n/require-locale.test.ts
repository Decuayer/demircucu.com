import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

const { requireLocale } = await import("./require-locale");

describe("requireLocale", () => {
  it("passes the site's locales through", () => {
    expect(requireLocale("tr")).toBe("tr");
    expect(requireLocale("en")).toBe("en");
  });

  it("is a 404 for anything else, such as a file name", () => {
    for (const value of ["favicon.ico", "llms.txt", "de", "", "TR"]) {
      expect(() => requireLocale(value), value).toThrow("NEXT_NOT_FOUND");
    }
  });
});
