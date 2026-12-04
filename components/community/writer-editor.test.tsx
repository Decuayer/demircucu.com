import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import tr from "@/messages/tr.json";

vi.mock("next/image", () => ({ default: () => null }));
const { WriterEditor } = await import("./writer-editor");

const doc = {
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "Merhaba" }] }],
};

function renderEditor(onChange = vi.fn(), editable = true) {
  render(
    <NextIntlClientProvider locale="tr" messages={tr}>
      <WriterEditor
        initial={doc}
        onChange={onChange}
        editable={editable}
        label="İçerik"
        placeholder="Yazın"
      />
    </NextIntlClientProvider>,
  );
  return onChange;
}

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify({ images: [] }))),
  );
  Element.prototype.scrollIntoView = vi.fn();
  // ProseMirror measures ranges; jsdom has no layout. An element's empty answers stand in.
  Range.prototype.getClientRects = () => document.createElement("span").getClientRects();
  Range.prototype.getBoundingClientRect = () =>
    document.createElement("span").getBoundingClientRect();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("WriterEditor", () => {
  it("offers only the allowed formatting and reports changes as a document", async () => {
    const onChange = renderEditor();
    const toolbar = await screen.findByRole("toolbar", { name: tr.writer.toolbar.label });
    for (const key of [
      "h2",
      "h3",
      "h4",
      "bold",
      "italic",
      "codeBlock",
      "link",
      "image",
      "rule",
    ] as const) {
      expect(screen.getByRole("button", { name: tr.writer.toolbar[key] })).toBeInTheDocument();
    }
    expect(toolbar).not.toHaveTextContent("H1");
    fireEvent.click(screen.getByRole("button", { name: tr.writer.toolbar.h2 }));
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    const [json, text, html] = onChange.mock.calls.at(-1) ?? [];
    expect(json.content[0]).toMatchObject({ type: "heading", attrs: { level: 2 } });
    expect(text.trim()).toBe("Merhaba");
    expect(html).toContain("<h2>Merhaba</h2>");
  });

  it("accepts only https and mailto links", async () => {
    renderEditor();
    fireEvent.click(await screen.findByRole("button", { name: tr.writer.toolbar.link }));
    const url = await screen.findByLabelText(tr.writer.link.url);
    fireEvent.change(url, { target: { value: "javascript:alert(1)" } });
    fireEvent.click(screen.getByRole("button", { name: tr.writer.link.apply }));
    expect(await screen.findByText(tr.writer.link.invalid)).toBeInTheDocument();
    fireEvent.change(url, { target: { value: "https://example.com" } });
    fireEvent.click(screen.getByRole("button", { name: tr.writer.link.apply }));
    await waitFor(() => expect(screen.queryByLabelText(tr.writer.link.url)).toBeNull());
  });

  it("has no toolbar when read-only and opens the image picker", async () => {
    renderEditor(vi.fn(), false);
    await screen.findByRole("textbox", { name: "İçerik" });
    expect(screen.queryByRole("toolbar")).toBeNull();
    cleanup();
    renderEditor();
    fireEvent.click(await screen.findByRole("button", { name: tr.writer.toolbar.image }));
    expect(await screen.findByText(tr.writer.image.empty)).toBeInTheDocument();
  });
});
