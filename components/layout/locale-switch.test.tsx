import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import tr from "@/messages/tr.json";
import en from "@/messages/en.json";
import { LocaleSwitch } from "./locale-switch";

const replace = vi.fn();
const url = vi.hoisted(() => ({ pathname: "/blog/hello-world", query: "tag=react&page=2" }));
vi.mock("@/i18n/navigation", () => ({
  usePathname: () => url.pathname,
  useRouter: () => ({ replace }),
  getPathname: ({ href, locale }: { href: string; locale: string }) => `/${locale}${href}`,
}));
vi.mock("@/lib/react/navigate", () => ({ navigateTo: (url: string) => replace(url) }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(url.query) }));

function renderSwitch(locale: "tr" | "en" = "tr") {
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === "tr" ? tr : en}>
      <LocaleSwitch />
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  replace.mockClear();
  window.location.hash = "";
});
afterEach(cleanup);

describe("LocaleSwitch", () => {
  it("is a labelled radio group with the current language checked and focusable", () => {
    renderSwitch("tr");
    const group = screen.getByRole("radiogroup", { name: "Dil" });
    expect(group).toBeInTheDocument();
    const turkish = screen.getByRole("radio", { name: "Türkçe" });
    const english = screen.getByRole("radio", { name: "English" });
    expect(turkish).toHaveAttribute("aria-checked", "true");
    expect(turkish).toHaveAttribute("tabindex", "0");
    expect(english).toHaveAttribute("aria-checked", "false");
    expect(english).toHaveAttribute("tabindex", "-1");
    expect(english).toHaveAttribute("lang", "en");
  });

  it("keeps the path, query and hash when switching", () => {
    window.location.hash = "#comments";
    renderSwitch("tr");
    fireEvent.click(screen.getByRole("radio", { name: "English" }));
    expect(replace).toHaveBeenCalledWith("/en/blog/hello-world?tag=react&page=2#comments");
  });

  it("never doubles the hash when the pathname already carries it", () => {
    window.location.hash = "#comments";
    url.pathname = "/blog/hello-world#comments";
    renderSwitch("tr");
    fireEvent.click(screen.getByRole("radio", { name: "English" }));
    expect(replace).toHaveBeenCalledWith("/en/blog/hello-world?tag=react&page=2#comments");
    url.pathname = "/blog/hello-world";
  });

  it("does nothing when the current language is chosen again", () => {
    renderSwitch("en");
    fireEvent.click(screen.getByRole("radio", { name: "English" }));
    expect(replace).not.toHaveBeenCalled();
  });

  it("works with the keyboard: arrows, Home and End move focus and select", () => {
    url.query = "";
    renderSwitch("tr");
    const group = screen.getByRole("radiogroup");
    act(() => screen.getByRole("radio", { name: "Türkçe" }).focus());
    fireEvent.keyDown(group, { key: "ArrowRight" });
    expect(screen.getByRole("radio", { name: "English" })).toHaveFocus();
    expect(replace).toHaveBeenLastCalledWith("/en/blog/hello-world");
    fireEvent.keyDown(group, { key: "End" });
    fireEvent.keyDown(group, { key: "Home" });
    fireEvent.keyDown(group, { key: "ArrowUp" });
    fireEvent.keyDown(group, { key: "Enter" });
    expect(replace).toHaveBeenCalledTimes(3);
  });
});
