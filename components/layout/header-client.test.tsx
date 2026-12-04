import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import tr from "@/messages/tr.json";
import HeaderClient, { isAdminPath } from "./header-client";

const replace = vi.fn();
const nav = vi.hoisted(() => ({ pathname: "/projects" }));
vi.mock("@/i18n/navigation", () => ({
  Link: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
  usePathname: () => nav.pathname,
  useRouter: () => ({ replace }),
  getPathname: ({ href, locale }: { href: string; locale: string }) => `/${locale}${href}`,
}));
vi.mock("@/lib/react/navigate", () => ({ navigateTo: (url: string) => replace(url) }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));

afterEach(() => {
  cleanup();
  nav.pathname = "/projects";
});

function renderHeader() {
  return render(
    <NextIntlClientProvider locale="tr" messages={tr}>
      <HeaderClient desktopAuth={<span>desktop-auth</span>} mobileAuth={<span>mobile-auth</span>} />
    </NextIntlClientProvider>,
  );
}

describe("HeaderClient", () => {
  it("starts with a skip link to the main content", () => {
    renderHeader();
    const links = screen.getAllByRole("link");
    expect(links[0]).toHaveTextContent("İçeriğe geç");
    expect(links[0]).toHaveAttribute("href", "#main-content");
  });

  it("labels the navigation and marks the current page", () => {
    renderHeader();
    const nav = screen.getByRole("navigation", { name: "Ana gezinme" });
    expect(nav).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Projelerim" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("names the icon-only controls and switches the language", () => {
    renderHeader();
    expect(screen.getByRole("button", { name: "Menüyü aç" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: "English" }));
    expect(replace).toHaveBeenCalledWith("/en/projects");
  });

  it("gives way to the admin menu on admin pages: a link back to the site, no site menu", () => {
    nav.pathname = "/admin/blog";
    renderHeader();
    expect(screen.getByTestId("back-to-site")).toHaveTextContent("Siteye dön");
    expect(screen.getByTestId("back-to-site")).toHaveAttribute("href", "/");
    expect(screen.queryByRole("navigation", { name: "Ana gezinme" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Menüyü aç" })).toBeNull();
    // Theme, language and the account menu stay.
    expect(screen.getByRole("radiogroup", { name: tr.nav.language })).toBeInTheDocument();
    expect(screen.getByText("desktop-auth")).toBeInTheDocument();
  });
});

describe("isAdminPath", () => {
  it("matches the admin section only", () => {
    expect(isAdminPath("/admin")).toBe(true);
    expect(isAdminPath("/admin/projects/1/edit")).toBe(true);
    expect(isAdminPath("/administrator")).toBe(false);
    expect(isAdminPath("/projects/admin")).toBe(false);
    expect(isAdminPath(null)).toBe(false);
  });
});
