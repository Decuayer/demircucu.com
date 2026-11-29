import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import tr from "@/messages/tr.json";
import en from "@/messages/en.json";
import type { SkillNode } from "@/lib/tags/tree";
import { SkillForestView } from "./skill-forest";

vi.mock("@/i18n/navigation", () => ({
  Link: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

afterEach(cleanup);

const skill = (slug: string, name: string, counts: SkillNode["counts"]): SkillNode => ({
  id: slug,
  slug,
  name,
  nameTr: null,
  nameEn: null,
  kind: "TOPIC",
  icon: null,
  order: 0,
  counts,
  children: [],
});

const forest = {
  categories: [],
  uncategorized: [
    skill("python", "Python", { projects: 1, experiences: 2, posts: 0 }),
    skill("go", "Go", { projects: 0, experiences: 3, posts: 0 }),
    skill("rust", "Rust", { projects: 0, experiences: 0, posts: 0 }),
  ],
};

const renderForest = (locale: "tr" | "en") =>
  render(
    <NextIntlClientProvider locale={locale} messages={locale === "tr" ? tr : en}>
      <SkillForestView forest={forest} locale={locale} />
    </NextIntlClientProvider>,
  );

describe("skill chip numbers", () => {
  it("say the number is a total of distinct content, with its parts", () => {
    renderForest("tr");
    const python = screen.getByRole("link", { name: /^Python/ });
    expect(python).toHaveAccessibleName("Python (3 içerikte kullanıldı: 1 proje, 2 deneyim)");
    expect(python).toHaveAttribute("title", "3 içerikte kullanıldı: 1 proje, 2 deneyim");
    expect(screen.getByRole("link", { name: /^Go/ })).toHaveAccessibleName(
      "Go (3 içerikte kullanıldı: 3 deneyim)",
    );
    // No content: no number and no label.
    const rust = screen.getByRole("link", { name: /^Rust/ });
    expect(rust).toHaveAccessibleName("Rust");
    expect(rust).not.toHaveAttribute("title");
  });

  it("are pluralised in English", () => {
    renderForest("en");
    expect(screen.getByRole("link", { name: /^Python/ })).toHaveAccessibleName(
      "Python (used in 3 items: 1 project, 2 experiences)",
    );
  });
});
