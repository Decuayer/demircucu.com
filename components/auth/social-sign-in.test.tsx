import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import tr from "@/messages/tr.json";
import en from "@/messages/en.json";

const m = vi.hoisted(() => ({
  startOAuthSignIn: vi.fn(),
  navigateTo: vi.fn(),
  connection: vi.fn(),
  search: new URLSearchParams(),
}));
vi.mock("@/app/actions/auth", () => ({ startOAuthSignIn: m.startOAuthSignIn }));
vi.mock("@/lib/react/navigate", () => ({ navigateTo: m.navigateTo }));
vi.mock("next/navigation", () => ({ useSearchParams: () => m.search }));
vi.mock("next/server", () => ({ connection: m.connection }));

const { SocialButtons } = await import("./social-buttons");
const { SocialSignIn } = await import("./social-sign-in");

function renderIn(locale: "tr" | "en", ui: ReactElement) {
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === "tr" ? tr : en}>
      {ui}
    </NextIntlClientProvider>,
  );
}

/** Renders the request-time part of <SocialSignIn /> (the async child inside its Suspense). */
async function renderRuntime(locale: "tr" | "en") {
  const boundary = SocialSignIn() as ReactElement<{ children: ReactElement }>;
  const runtime = boundary.props.children;
  const element = await (runtime.type as () => Promise<ReactElement | null>)();
  return element ? renderIn(locale, element) : null;
}

beforeEach(() => {
  m.search = new URLSearchParams();
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllEnvs();
});

describe("SocialSignIn flags", () => {
  it("reads the flags per request, after connection()", async () => {
    vi.stubEnv("AUTH_GOOGLE_ENABLED", "true");
    vi.stubEnv("AUTH_LINKEDIN_ENABLED", "true");
    vi.stubEnv("AUTH_APPLE_ENABLED", "");
    await renderRuntime("en");
    expect(m.connection).toHaveBeenCalledOnce();
    expect(screen.getByRole("button", { name: "Continue with Google" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Continue with LinkedIn" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Apple/ })).toBeNull();
  });

  it("renders nothing, not even the divider, when every provider is off", async () => {
    vi.stubEnv("AUTH_GOOGLE_ENABLED", "false");
    vi.stubEnv("AUTH_LINKEDIN_ENABLED", "TRUE");
    vi.stubEnv("AUTH_APPLE_ENABLED", "");
    expect(await renderRuntime("tr")).toBeNull();
  });
});

describe("SocialButtons", () => {
  it("sends the browser to the provider page and keeps next", async () => {
    m.search = new URLSearchParams({ next: "/tr/blog" });
    m.startOAuthSignIn.mockResolvedValue({
      success: true,
      url: "https://p.supabase.co/auth/v1/authorize?provider=google",
    });
    renderIn("tr", <SocialButtons providers={["google", "linkedin_oidc"]} />);
    const google = screen.getByRole("button", { name: "Google ile devam et" });
    fireEvent.click(google);
    await waitFor(() =>
      expect(m.navigateTo).toHaveBeenCalledWith(
        "https://p.supabase.co/auth/v1/authorize?provider=google",
      ),
    );
    expect(m.startOAuthSignIn).toHaveBeenCalledWith("google", "tr", "/tr/blog");
    // Both buttons stay disabled while the browser leaves.
    expect(screen.getByRole("button", { name: "LinkedIn ile devam et" })).toBeDisabled();
  });

  it("shows a translated error and lets the user try again", async () => {
    m.startOAuthSignIn.mockResolvedValue({ error: "providerDisabled" });
    renderIn("en", <SocialButtons providers={["linkedin_oidc"]} />);
    const linkedin = screen.getByRole("button", { name: "Continue with LinkedIn" });
    fireEvent.click(linkedin);
    expect(await screen.findByText(en.errors.providerDisabled)).toBeInTheDocument();
    expect(m.startOAuthSignIn).toHaveBeenCalledWith("linkedin_oidc", "en", undefined);
    expect(m.navigateTo).not.toHaveBeenCalled();
    await waitFor(() => expect(linkedin).toBeEnabled());
  });
});
