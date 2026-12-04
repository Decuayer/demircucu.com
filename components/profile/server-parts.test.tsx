import { cleanup, render, screen } from "@testing-library/react";
import { createTranslator } from "next-intl";
import type { Profile } from "@prisma/client";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import tr from "@/messages/tr.json";

vi.mock("next-intl/server", () => ({
  getTranslations: async ({ namespace }: { namespace: "profile" }) =>
    createTranslator({ locale: "tr", messages: tr, namespace }),
}));
vi.mock("next/image", () => ({
  // A plain element is enough here: the test checks the source and the text alternative.
  default: ({ src, alt }: { src: string; alt: string }) => (
    <span role="img" aria-label={alt} data-src={src} />
  ),
}));

const { IdentityCard } = await import("./identity-card");
const { SettingsBlock, SectionSkeleton } = await import("./section");

const base: Profile = {
  id: "u1",
  email: "ali@example.test",
  name: "Ali Veli",
  avatar: null,
  username: "ali.veli",
  usernameConfirmedAt: null,
  usernameChangedAt: null,
  displayNamePreference: "FULL_NAME",
  bio: null,
  avatarPath: null,
  onboardingCompletedAt: null,
  editorTourCompletedAt: null,
  emailVerifiedAt: null,
  lastSignInAt: null,
  authProviders: [],
  bannedAt: null,
  bannedUntil: null,
  banReason: null,
  bannedById: null,
  role: "MODERATOR",
  createdAt: new Date("2026-01-15T10:00:00Z"),
  updatedAt: new Date("2026-01-15T10:00:00Z"),
};

async function show(node: Promise<ReactNode>) {
  render(<>{await node}</>);
}

afterEach(cleanup);

describe("IdentityCard", () => {
  it("shows the public name, username, role and join date with an initial", async () => {
    await show(IdentityCard({ user: base, locale: "tr" }));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Ali Veli");
    expect(screen.getByText("@ali.veli")).toBeInTheDocument();
    expect(screen.getByText("Moderatör")).toBeInTheDocument();
    expect(screen.getByText("15.01.2026 tarihinden beri üye")).toBeInTheDocument();
    expect(screen.getByText("A")).toBeInTheDocument();
  });

  it("uses the avatar and the username preference; falls back to the e-mail", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.test");
    await show(
      IdentityCard({
        user: { ...base, displayNamePreference: "USERNAME", avatarPath: "users/u1/a.webp" },
        locale: "tr",
      }),
    );
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("@ali.veli");
    expect(screen.getByRole("img", { name: "@ali.veli profil fotoğrafı" })).toHaveAttribute(
      "data-src",
      "https://project.supabase.test/storage/v1/object/public/media/users/u1/a.webp",
    );
    vi.unstubAllEnvs();
    cleanup();
    await show(IdentityCard({ user: { ...base, name: null, username: null }, locale: "tr" }));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("ali@example.test");
  });
});

describe("SettingsBlock", () => {
  it("renders the title, description and the danger tone", () => {
    render(
      <SettingsBlock title="Hesabı sil" description="Geri alınamaz" tone="danger">
        <p>içerik</p>
      </SettingsBlock>,
    );
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Hesabı sil");
    expect(screen.getByText("Geri alınamaz")).toBeInTheDocument();
    expect(document.querySelector("section")?.className).toContain("border-destructive");
    cleanup();
    render(<SettingsBlock title="Profil">x</SettingsBlock>);
    expect(document.querySelector("section")?.className).not.toContain("border-destructive");
    render(<SectionSkeleton />);
  });
});
