import { describe, expect, it } from "vitest";
import { displayInitial, getPublicDisplayName } from "./display-name";

describe("getPublicDisplayName", () => {
  const base = { name: "Ayşe Yılmaz", username: "ayse.yilmaz" };
  it("follows the preference", () => {
    expect(getPublicDisplayName({ ...base, displayNamePreference: "FULL_NAME" })).toBe(
      "Ayşe Yılmaz",
    );
    expect(getPublicDisplayName({ ...base, displayNamePreference: "USERNAME" })).toBe(
      "@ayse.yilmaz",
    );
  });
  it("falls back to what exists", () => {
    expect(
      getPublicDisplayName({ name: " ", username: "x_1", displayNamePreference: "FULL_NAME" }),
    ).toBe("@x_1");
    expect(
      getPublicDisplayName({ name: "Ali", username: null, displayNamePreference: "USERNAME" }),
    ).toBe("Ali");
    expect(
      getPublicDisplayName({ name: null, username: null, displayNamePreference: "FULL_NAME" }),
    ).toBeNull();
  });
  it("gives an initial without the @", () => {
    expect(displayInitial("@ilker")).toBe("İ");
    expect(displayInitial("ayşe")).toBe("A");
    expect(displayInitial(null)).toBeNull();
  });
});
