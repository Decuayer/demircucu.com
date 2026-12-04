import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import tr from "@/messages/tr.json";
import en from "@/messages/en.json";

const actions = vi.hoisted(() => ({
  completeOnboarding: vi.fn(),
  changeUsername: vi.fn(),
  updateProfileDetails: vi.fn(),
  setAvatar: vi.fn(),
  removeAvatar: vi.fn(),
  resumeOnboardedSession: vi.fn(),
  signOutOtherSessions: vi.fn(),
  setBlogStatusEmails: vi.fn(),
  deleteOwnAccount: vi.fn(),
  navigateTo: vi.fn(),
}));
vi.mock("@/app/actions/onboarding", () => ({
  completeOnboarding: actions.completeOnboarding,
  changeUsername: actions.changeUsername,
}));
vi.mock("@/app/actions/profile", () => ({
  updateProfileDetails: actions.updateProfileDetails,
  setAvatar: actions.setAvatar,
  removeAvatar: actions.removeAvatar,
  resumeOnboardedSession: actions.resumeOnboardedSession,
  signOutOtherSessions: actions.signOutOtherSessions,
}));
vi.mock("@/app/actions/notifications", () => ({
  setBlogStatusEmails: actions.setBlogStatusEmails,
}));
vi.mock("@/app/actions/admin-users", () => ({ deleteOwnAccount: actions.deleteOwnAccount }));
vi.mock("@/lib/react/navigate", () => ({ navigateTo: actions.navigateTo }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
  usePathname: () => "/tr/profile",
}));
vi.mock("@/i18n/navigation", () => ({
  Link: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
  usePathname: () => "/profile/account",
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const { OnboardingForm, ResumeSession } = await import("@/app/[locale]/onboarding/form");
const { UsernameField, USERNAME_CHECK_DELAY_MS } = await import("./username-field");
const { DetailsForm } = await import("./profile-forms");
const { ProfileNav } = await import("./profile-nav");
const { DeleteAccountForm, StatusEmailsSwitch } = await import("./settings-forms");
const { UnsavedChangesProvider } = await import("@/components/admin/unsaved-changes");

function renderIn(ui: ReactNode, locale: "tr" | "en" = "tr") {
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === "tr" ? tr : en}>
      <UnsavedChangesProvider>{ui}</UnsavedChangesProvider>
    </NextIntlClientProvider>,
  );
}

const fetchMock = vi.fn<typeof fetch>();
beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  Object.values(actions).forEach((mock) => mock.mockReset());
});

describe("UsernameField", () => {
  function Harness({ initial, current }: { initial: string; current?: string }) {
    const [value, setValue] = [initial, vi.fn()];
    return <UsernameField value={value} onChange={setValue} current={current} />;
  }

  it("checks availability once after typing stops and shows the answer", async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ available: false, reason: "taken" })),
    );
    renderIn(<Harness initial="Ayse" />);
    expect(screen.getByRole("status")).toHaveTextContent(tr.profile.username.checking);
    await waitFor(
      () => expect(screen.getByRole("status")).toHaveTextContent(tr.profile.username.taken),
      {
        timeout: USERNAME_CHECK_DELAY_MS + 1000,
      },
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe("/api/username/availability?username=ayse");
  });

  it("does not check the user's own name and reports rate limits", async () => {
    renderIn(<Harness initial="test.user" current="test.user" />);
    expect(screen.getByRole("status")).toHaveTextContent(tr.profile.username.current);
    cleanup();
    fetchMock.mockResolvedValue(new Response("{}", { status: 429 }));
    renderIn(<Harness initial="other" />);
    await waitFor(
      () => expect(screen.getByRole("status")).toHaveTextContent(tr.profile.username.rateLimited),
      {
        timeout: USERNAME_CHECK_DELAY_MS + 1000,
      },
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("OnboardingForm", () => {
  it("prefills, previews the public name and continues to next", async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ available: true, username: "ayse.yilmaz" })),
    );
    actions.completeOnboarding.mockResolvedValue({ success: true, username: "ayse.yilmaz" });
    renderIn(
      <OnboardingForm
        next="/tr/blog"
        proposedUsername="ayse.yilmaz"
        name="Ayşe Yılmaz"
        nameFromProvider
        displayNamePreference="FULL_NAME"
      />,
    );
    expect(screen.getByLabelText(tr.profile.username.label)).toHaveValue("ayse.yilmaz");
    expect(screen.getByText(tr.onboarding.nameHint)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: /Kullanıcı adı/ }));
    expect(screen.getByText("Yorumlarda böyle görünür: @ayse.yilmaz")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: tr.onboarding.submit }));
    await waitFor(() => expect(actions.navigateTo).toHaveBeenCalledWith("/tr/blog"));
    expect(actions.completeOnboarding).toHaveBeenCalledWith({
      username: "ayse.yilmaz",
      name: "Ayşe Yılmaz",
      displayNamePreference: "USERNAME",
    });
  });

  it("shows translated errors and stays", async () => {
    actions.completeOnboarding.mockResolvedValue({
      error: "invalidInput",
      fieldErrors: { username: ["usernameReserved"] },
    });
    renderIn(
      <OnboardingForm
        next="/en"
        proposedUsername="admin"
        name=""
        nameFromProvider={false}
        displayNamePreference="FULL_NAME"
      />,
      "en",
    );
    fireEvent.click(screen.getByRole("button", { name: en.onboarding.submit }));
    expect(await screen.findByText(en.validation.usernameReserved)).toBeInTheDocument();
    expect(actions.navigateTo).not.toHaveBeenCalled();
  });

  it("resumes a finished profile's session and continues", async () => {
    actions.resumeOnboardedSession.mockResolvedValue({ success: true });
    renderIn(<ResumeSession next="/tr/profile" />);
    await waitFor(() => expect(actions.navigateTo).toHaveBeenCalledWith("/tr/profile"));
  });
});

describe("profile sections", () => {
  it("marks the current section in the menu", () => {
    renderIn(<ProfileNav />);
    expect(screen.getByRole("navigation", { name: tr.profile.sectionsLabel })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: tr.profile.sections.account })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByRole("link", { name: tr.profile.sections.profile })).not.toHaveAttribute(
      "aria-current",
    );
  });

  it("saves the details only when changed and shows the unsaved badge", async () => {
    actions.updateProfileDetails.mockResolvedValue({ success: true });
    renderIn(
      <DetailsForm
        initial={{ name: "Ali", displayNamePreference: "FULL_NAME", bio: "" }}
        username="ali"
      />,
    );
    const save = screen.getByRole("button", { name: tr.profile.save });
    expect(save).toBeDisabled();
    fireEvent.change(screen.getByLabelText(tr.profile.details.bio), {
      target: { value: "Merhaba" },
    });
    expect(screen.getByTestId("unsaved-badge")).toBeInTheDocument();
    expect(screen.getByText("7/500")).toBeInTheDocument();
    fireEvent.click(save);
    await waitFor(() =>
      expect(actions.updateProfileDetails).toHaveBeenCalledWith({
        name: "Ali",
        displayNamePreference: "FULL_NAME",
        bio: "Merhaba",
      }),
    );
    await waitFor(() => expect(screen.queryByTestId("unsaved-badge")).toBeNull());
  });

  it("asks for the username and a last confirmation before deleting the account", async () => {
    actions.deleteOwnAccount.mockResolvedValue({ success: true });
    renderIn(<DeleteAccountForm username="ali" hasPosts />);
    const remove = screen.getByRole("button", { name: tr.profile.danger.delete });
    expect(remove).toBeDisabled();
    fireEvent.click(screen.getByLabelText(tr.profile.danger.postsRemove));
    fireEvent.change(screen.getByLabelText(/Onaylamak için/), { target: { value: "ALI" } });
    fireEvent.click(remove);
    const dialog = await screen.findByRole("alertdialog");
    expect(actions.deleteOwnAccount).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.click(screen.getAllByRole("button", { name: tr.profile.danger.delete }).at(-1)!);
    });
    expect(dialog).toBeInTheDocument();
    await waitFor(() => expect(actions.deleteOwnAccount).toHaveBeenCalledWith({ posts: "remove" }));
    await waitFor(() => expect(actions.navigateTo).toHaveBeenCalledWith("/tr"));
  });

  it("saves the review e-mail switch at once and reverts it on failure", async () => {
    actions.setBlogStatusEmails.mockResolvedValue({ error: "serverError" });
    renderIn(<StatusEmailsSwitch enabled />);
    const toggle = screen.getByRole("switch", { name: tr.profile.notifications.statusEmails });
    expect(toggle).toBeChecked();
    fireEvent.click(toggle);
    await waitFor(() => expect(actions.setBlogStatusEmails).toHaveBeenCalledWith(false));
    await waitFor(() => expect(toggle).toBeChecked());
  });
});
