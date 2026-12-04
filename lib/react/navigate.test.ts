// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
import { navigateTo } from "./navigate";

afterEach(() => vi.unstubAllGlobals());

it("loads the exact URL", () => {
  const assign = vi.fn();
  vi.stubGlobal("window", { location: { assign } });
  navigateTo("/en/blog/hello-world?ref=x#comments");
  expect(assign).toHaveBeenCalledWith("/en/blog/hello-world?ref=x#comments");
});
