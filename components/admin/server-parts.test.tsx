import { cleanup, render, screen, within } from "@testing-library/react";
import { createTranslator } from "next-intl";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import tr from "@/messages/tr.json";

type Namespace = "adminAudit" | "adminLists" | "adminNotifications";
vi.mock("next-intl/server", () => ({
  getTranslations: async (input: Namespace | { namespace: Namespace }) =>
    createTranslator({
      locale: "tr",
      messages: tr,
      namespace: typeof input === "string" ? input : input.namespace,
    }),
}));
vi.mock("@/i18n/navigation", () => ({
  Link: ({
    href,
    children,
    ...rest
  }: {
    href: string | { pathname: string; query?: Record<string, string> };
    children: ReactNode;
  }) => (
    <a
      href={
        typeof href === "string"
          ? href
          : `${href.pathname}?${new URLSearchParams(href.query).toString()}`
      }
      {...rest}
    >
      {children}
    </a>
  ),
}));

const { AuditTable } = await import("./audit-table");
const { FilterSelect, Pagination, SearchForm } = await import("./list-controls");
const { NotificationsNav } = await import("./notifications/sub-nav");
const { PageHeader } = await import("./page-header");

async function show(node: Promise<ReactNode> | ReactNode) {
  render(<>{await node}</>);
}

afterEach(cleanup);

const base = {
  id: "a1",
  occurredAt: new Date("2026-12-01T10:00:00Z"),
  actorId: "u1",
  actorType: "ADMIN" as const,
  actorRole: "ADMIN" as const,
  action: "user.banned",
  targetType: "user",
  targetId: "u2",
  outcome: "SUCCESS" as const,
  reason: "spam",
  changes: { role: { before: "USER", after: "MODERATOR" } },
  requestId: "req-1",
  ipAddress: "203.0.113.7",
  userAgent: "UA",
  metadata: { permanent: true },
  actorLabel: "@site.admin",
};

describe("AuditTable", () => {
  it("links actors and user targets, and opens the details", async () => {
    await show(
      AuditTable({
        locale: "tr",
        caption: "Audit",
        rows: [
          base,
          {
            ...base,
            id: "a2",
            actorId: null,
            actorType: "ANONYMOUS",
            actorRole: null,
            actorLabel: null,
            targetType: "blog_post",
            targetId: "p1",
            outcome: "DENIED",
            reason: null,
            changes: null,
            metadata: null,
            requestId: null,
            ipAddress: null,
            userAgent: null,
          },
          {
            ...base,
            id: "a3",
            targetType: null,
            targetId: null,
            outcome: "FAILURE",
            actorLabel: null,
          },
        ],
      }),
    );
    const table = screen.getByRole("table", { name: "Audit" });
    expect(within(table).getByRole("link", { name: "@site.admin" })).toHaveAttribute(
      "href",
      "/admin/users/u1",
    );
    expect(within(table).getByRole("link", { name: "user:u2" })).toHaveAttribute(
      "href",
      "/admin/users/u2",
    );
    expect(table).toHaveTextContent("Anonim");
    expect(table).toHaveTextContent("blog_post:p1");
    expect(table).toHaveTextContent("Reddedildi");
    expect(table).toHaveTextContent("Başarısız");
    expect(table).toHaveTextContent('"permanent": true');
    expect(table).toHaveTextContent("IP: 203.0.113.7");
    expect(within(table).getByRole("link", { name: "u1" })).toBeInTheDocument();
  });

  it("says when there are no records", async () => {
    await show(AuditTable({ locale: "tr", caption: "Audit", rows: [] }));
    expect(screen.getByText("Kayıt yok.")).toBeInTheDocument();
  });
});

describe("list controls", () => {
  it("renders a GET search form with filters, or filters only", async () => {
    await show(
      SearchForm({
        label: "Kullanıcı ara",
        q: "ayşe",
        children: (
          <FilterSelect
            name="role"
            label="Rol"
            value="ADMIN"
            options={[
              { value: "", label: "Tümü" },
              { value: "ADMIN", label: "Yönetici" },
            ]}
          />
        ),
      }),
    );
    const form = screen.getByRole("search", { name: "Kullanıcı ara" });
    expect(form).toHaveAttribute("method", "get");
    expect(screen.getByRole("searchbox", { name: "Ara" })).toHaveValue("ayşe");
    expect(screen.getByRole("combobox", { name: "Rol" })).toHaveValue("ADMIN");
    cleanup();
    await show(SearchForm({ label: "Filtre", hideSearch: true }));
    expect(screen.queryByRole("searchbox")).toBeNull();
  });

  it("pages keep the other parameters and disable the ends", async () => {
    await show(
      Pagination({
        pathname: "/admin/users",
        query: { q: "a", page: "2" },
        page: 2,
        pageSize: 25,
        total: 60,
      }),
    );
    expect(screen.getByText("60 kayıt · sayfa 2/3")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Önceki" })).toHaveAttribute(
      "href",
      "/admin/users?q=a",
    );
    expect(screen.getByRole("link", { name: "Sonraki" })).toHaveAttribute(
      "href",
      "/admin/users?q=a&page=3",
    );
    cleanup();
    await show(
      Pagination({ pathname: "/admin/users", query: {}, page: 1, pageSize: 25, total: 0 }),
    );
    expect(screen.getByRole("link", { name: "Önceki" })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("link", { name: "Sonraki" })).toHaveAttribute("aria-disabled", "true");
  });
});

describe("headers and sub-navigation", () => {
  it("shows admin-only tabs to admins only", async () => {
    await show(NotificationsNav({ current: "preferences", canManage: false }));
    const nav = screen.getByRole("navigation", { name: "Bildirim bölümleri" });
    expect(
      within(nav)
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual(["Bildirimler", "Tercihler"]);
    expect(within(nav).getByRole("link", { name: "Tercihler" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    cleanup();
    await show(NotificationsNav({ current: "channels", canManage: true }));
    expect(screen.getAllByRole("link")).toHaveLength(4);
    render(
      <PageHeader
        title="Kullanıcılar"
        description="Hesaplar"
        actions={<button type="button">Yeni</button>}
      />,
    );
    expect(screen.getByRole("heading", { level: 1, name: "Kullanıcılar" })).toBeInTheDocument();
    expect(screen.getByText("Hesaplar")).toBeInTheDocument();
  });
});
