import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import tr from "@/messages/tr.json";
import BlogClient, { MOST_READ_MIN_POSTS, type BlogClientProps } from "./client";

vi.mock("@/i18n/navigation", () => ({
  Link: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("next/navigation", () => ({ useParams: () => ({ locale: "tr" }) }));

afterEach(cleanup);

const post = (n: number) =>
  ({
    id: `p${n}`,
    slug: `yazi-${n}`,
    titleTr: `Yazı ${n}`,
    titleEn: `Post ${n}`,
    excerptTr: "Özet",
    excerptEn: "Excerpt",
    contentTr: "<p>Metin</p>",
    contentEn: "<p>Text</p>",
    viewCount: n,
    createdAt: new Date(`2025-0${n}-01T12:00:00Z`),
    tags: [],
  }) as unknown as BlogClientProps["posts"][number];

const renderBlog = (props: BlogClientProps) =>
  render(
    <NextIntlClientProvider locale="tr" messages={tr}>
      <BlogClient {...props} />
    </NextIntlClientProvider>,
  );

describe("BlogClient", () => {
  it("says there are no posts, and offers to clear an active filter", () => {
    renderBlog({ posts: [] });
    expect(screen.getByRole("status")).toHaveTextContent("Henüz yayımlanmış yazı yok.");
    expect(screen.queryByRole("link", { name: "Filtreyi kaldır" })).toBeNull();
    cleanup();

    renderBlog({ posts: [], filtered: true });
    expect(screen.getByRole("status")).toHaveTextContent("Bu etiketle yayımlanmış yazı yok.");
    expect(screen.getByRole("link", { name: "Filtreyi kaldır" })).toHaveAttribute("href", "/blog");
  });

  it("lists a few posts newest first without the 'most read' tab", () => {
    renderBlog({ posts: [post(1), post(3), post(2)] });
    expect(screen.queryByRole("tab")).toBeNull();
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([
      "Yazı 3",
      "Yazı 2",
      "Yazı 1",
    ]);
  });

  it(`offers 'most read' from ${MOST_READ_MIN_POSTS} posts`, () => {
    renderBlog({ posts: [post(1), post(2), post(3), post(4)] });
    expect(screen.getByRole("tab", { name: /En Çok Okunanlar/ })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Son Paylaşılanlar/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });
});
