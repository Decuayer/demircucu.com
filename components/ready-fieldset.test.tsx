import { cleanup, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { ReadyFieldset } from "./ready-fieldset";

afterEach(cleanup);

const form = (className?: string) => (
  <form>
    <ReadyFieldset className={className}>
      <label htmlFor="name">Ad</label>
      <input id="name" name="name" />
      <button type="submit">Gönder</button>
    </ReadyFieldset>
  </form>
);

describe("ReadyFieldset", () => {
  it("is disabled and busy in the server HTML (before React takes the page over)", () => {
    const html = renderToString(form());
    expect(html).toMatch(/<fieldset[^>]*\bdisabled=""/);
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('data-ready="false"');
    expect(html).toContain("contents");
  });

  it("is enabled in the browser, with the form's spacing when given", () => {
    render(form("space-y-4"));
    const fieldset = screen.getByRole("group");
    expect(fieldset).not.toBeDisabled();
    expect(fieldset).not.toHaveAttribute("aria-busy");
    expect(fieldset).toHaveAttribute("data-ready", "true");
    expect(fieldset).toHaveClass("space-y-4");
    expect(fieldset).not.toHaveClass("contents");
    expect(screen.getByRole("button", { name: "Gönder" })).toBeEnabled();
    expect(screen.getByLabelText("Ad")).toBeEnabled();
  });
});
