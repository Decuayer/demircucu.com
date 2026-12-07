import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import tr from "@/messages/tr.json";

const m = vi.hoisted(() => ({
  refresh: vi.fn(),
  push: vi.fn(),
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
  bulkModerateComments: vi.fn(),
  bulkManageMessages: vi.fn(),
  setContactMessageRead: vi.fn(),
  deleteBlogPost: vi.fn(),
  reviewCommunityPost: vi.fn(),
  reviewPostRevision: vi.fn(),
  banUser: vi.fn(),
  unbanUser: vi.fn(),
  setUserRole: vi.fn(),
  updateUserProfile: vi.fn(),
  deleteUserAccount: vi.fn(),
  listMyNotifications: vi.fn(),
  markNotificationsRead: vi.fn(),
  markAllNotificationsRead: vi.fn(),
  updateNotificationPreference: vi.fn(),
  saveNotificationChannel: vi.fn(),
  testNotificationChannel: vi.fn(),
  setNotificationChannelEnabled: vi.fn(),
  clearNotificationChannel: vi.fn(),
  retryNotificationDelivery: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: m.refresh, push: m.push, back: vi.fn() }),
  usePathname: () => "/tr/admin",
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
  usePathname: () => "/admin/blog/review/x",
}));
vi.mock("sonner", () => ({ toast: { error: m.toastError, success: m.toastSuccess } }));
vi.mock("@/app/actions/admin-users", () => ({
  bulkModerateComments: m.bulkModerateComments,
  bulkManageMessages: m.bulkManageMessages,
  banUser: m.banUser,
  unbanUser: m.unbanUser,
  setUserRole: m.setUserRole,
  updateUserProfile: m.updateUserProfile,
  deleteUserAccount: m.deleteUserAccount,
}));
vi.mock("@/app/actions/admin", () => ({
  setContactMessageRead: m.setContactMessageRead,
  deleteBlogPost: m.deleteBlogPost,
}));
vi.mock("@/app/actions/community-blog", () => ({
  reviewCommunityPost: m.reviewCommunityPost,
  reviewPostRevision: m.reviewPostRevision,
}));
vi.mock("@/app/actions/notifications", () => ({
  listMyNotifications: m.listMyNotifications,
  markNotificationsRead: m.markNotificationsRead,
  markAllNotificationsRead: m.markAllNotificationsRead,
  updateNotificationPreference: m.updateNotificationPreference,
  saveNotificationChannel: m.saveNotificationChannel,
  testNotificationChannel: m.testNotificationChannel,
  setNotificationChannelEnabled: m.setNotificationChannelEnabled,
  clearNotificationChannel: m.clearNotificationChannel,
  retryNotificationDelivery: m.retryNotificationDelivery,
}));

const { param, withParams } = await import("./list-controls");
const { NotificationBell, BELL_POLL_MS } = await import("./notification-bell");
const { Inbox } = await import("./notifications/inbox");
const { PreferenceMatrixForm } = await import("./notifications/preferences");
const { ChannelForm } = await import("./notifications/channels");
const { RetryButton } = await import("./notifications/retry-button");
const { ReviewActions, decisionsFor } = await import("./review/review-actions");
const { DiffView } = await import("./review/diff-view");
const { BanForm, DeleteUserForm, ProfileEditForm, RoleForm } = await import("./users/user-actions");
const { default: CommentsClient } = await import("@/app/[locale]/admin/comments/client");
const { default: ContactsClient } = await import("@/app/[locale]/admin/contacts/client");
const { default: AdminLayout, activeAdminItem } =
  await import("@/app/[locale]/admin/client-layout");
const { ROLE_PERMISSIONS } = await import("@/lib/auth/permissions");
const { UnsavedChangesProvider } = await import("./unsaved-changes");

function renderTr(ui: ReactNode) {
  return render(
    <NextIntlClientProvider locale="tr" messages={tr}>
      <UnsavedChangesProvider>{ui}</UnsavedChangesProvider>
    </NextIntlClientProvider>,
  );
}

const fetchMock = vi.fn<typeof fetch>();
beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockResolvedValue(new Response(JSON.stringify({ unread: 0 })));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  Object.values(m).forEach((mock) => mock.mockReset());
});

describe("list helpers", () => {
  it("reads the first value and replaces parameters", () => {
    expect(param({ q: ["a", "b"] }, "q")).toBe("a");
    expect(param({ q: "" }, "q")).toBeUndefined();
    expect(
      withParams({ q: "x", page: "3", empty: undefined }, { page: null, status: "hidden" }),
    ).toEqual({ q: "x", status: "hidden" });
  });
});

describe("admin menu", () => {
  it("picks the longest matching section and shows only the role's sections", () => {
    expect(activeAdminItem("/admin/blog/review/abc")?.key).toBe("review");
    expect(activeAdminItem("/admin/blog/1/edit")?.key).toBe("blog");
    expect(activeAdminItem("/admin")?.key).toBe("dashboard");
    expect(activeAdminItem("/admin/blogger")).toBeUndefined();
    renderTr(<AdminLayout permissions={ROLE_PERMISSIONS.MODERATOR}>x</AdminLayout>);
    const nav = screen.getAllByRole("navigation", { name: tr.admin.adminNav })[0]!;
    expect(
      within(nav)
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual([tr.admin.review, tr.admin.comments, tr.admin.notifications]);
  });
});

describe("NotificationBell", () => {
  it("shows the unread count and polls while visible", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    fetchMock
      .mockResolvedValueOnce(new Response(JSON.stringify({ unread: 3 })))
      .mockResolvedValue(new Response(JSON.stringify({ unread: 120 })));
    renderTr(<NotificationBell />);
    expect(await screen.findByRole("link", { name: "Bildirimler, 3 okunmamış" })).toHaveAttribute(
      "href",
      "/admin/notifications",
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(BELL_POLL_MS);
    });
    expect(await screen.findByText("99+")).toBeInTheDocument();
  });
});

describe("Inbox", () => {
  const item = (id: string, read = false) => ({
    id,
    severity: "CRITICAL" as const,
    count: 2,
    link: "/admin/audit",
    readAt: read ? new Date() : null,
    updatedAt: new Date("2026-12-01T10:00:00Z"),
    title: `Başlık ${id}`,
    summary: "Özet",
  });
  it("marks one and all read, and loads more", async () => {
    m.markAllNotificationsRead.mockResolvedValue({ success: true, count: 1 });
    m.markNotificationsRead.mockResolvedValue({ success: true, count: 1 });
    m.listMyNotifications.mockResolvedValue({
      success: true,
      items: [item("n3", true)],
      nextCursor: null,
    });
    renderTr(<Inbox initial={[item("n1"), item("n2")]} nextCursor="n2" unreadOnly={false} />);
    expect(screen.getAllByText("×2")).toHaveLength(2);
    expect(screen.getAllByText("Kritik")).toHaveLength(2);
    fireEvent.click(screen.getAllByRole("button", { name: tr.adminNotifications.markRead })[0]!);
    expect(m.markNotificationsRead).toHaveBeenCalledWith({ ids: ["n1"] });
    fireEvent.click(screen.getByRole("button", { name: tr.adminNotifications.loadMore }));
    expect(await screen.findByText("Başlık n3")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: tr.adminNotifications.loadMore })).toBeNull();
    const markAll = screen.getByRole("button", { name: tr.adminNotifications.markAllRead });
    await waitFor(() => expect(markAll).toBeEnabled());
    fireEvent.click(markAll);
    await waitFor(() => expect(m.refresh).toHaveBeenCalled());
  });
});

describe("PreferenceMatrixForm", () => {
  const matrix = {
    sections: [
      {
        section: "COMMENTS" as const,
        enabled: true,
        events: [
          {
            type: "comment.created" as const,
            cells: [
              { channel: "IN_APP" as const, enabled: true, isDefault: true },
              { channel: "EMAIL" as const, enabled: false, isDefault: true },
            ],
          },
        ],
      },
      { section: "SYSTEM" as const, enabled: true, events: [] },
    ],
    channels: [
      {
        channel: "EMAIL" as const,
        settings: {
          enabled: true,
          emailMode: "INSTANT" as const,
          quietStartMin: null,
          quietEndMin: null,
          timeZone: "Europe/Istanbul",
        },
      },
      {
        channel: "SMS" as const,
        settings: {
          enabled: true,
          emailMode: "INSTANT" as const,
          quietStartMin: 1320,
          quietEndMin: 420,
          timeZone: "Europe/Istanbul",
        },
      },
    ],
  };
  it("saves cells, sections and channel settings, and reverts a failed change", async () => {
    m.updateNotificationPreference
      .mockResolvedValueOnce({ success: true })
      .mockResolvedValueOnce({ error: "serverError" })
      .mockResolvedValue({ success: true });
    renderTr(<PreferenceMatrixForm matrix={matrix} />);
    expect(screen.queryByText(tr.adminNotifications.sectionNames.SYSTEM)).toBeNull();
    const email = screen.getByRole("checkbox", { name: "Yeni yorum: E-posta" });
    fireEvent.click(email);
    await waitFor(() =>
      expect(m.updateNotificationPreference).toHaveBeenCalledWith({
        kind: "event",
        eventType: "comment.created",
        channel: "EMAIL",
        enabled: true,
      }),
    );
    const section = screen.getByRole("checkbox", { name: tr.adminNotifications.sectionOn });
    fireEvent.click(section);
    await waitFor(() => expect(m.toastError).toHaveBeenCalled());
    await waitFor(() => expect(section).toBeChecked());

    expect(screen.getByLabelText(tr.adminNotifications.quietStart)).toHaveValue("22:00");
    fireEvent.click(
      screen.getByRole("radio", { name: tr.adminNotifications.emailModes.DAILY_DIGEST }),
    );
    fireEvent.click(screen.getAllByRole("button", { name: tr.adminNotifications.save })[0]!);
    await waitFor(() =>
      expect(m.updateNotificationPreference).toHaveBeenLastCalledWith({
        kind: "channel",
        channel: "EMAIL",
        enabled: true,
        emailMode: "DAILY_DIGEST",
      }),
    );
    fireEvent.change(screen.getByLabelText(tr.adminNotifications.quietEnd), {
      target: { value: "06:30" },
    });
    fireEvent.click(screen.getAllByRole("button", { name: tr.adminNotifications.save })[1]!);
    await waitFor(() =>
      expect(m.updateNotificationPreference).toHaveBeenLastCalledWith({
        kind: "channel",
        channel: "SMS",
        enabled: true,
        quietStartMin: 1320,
        quietEndMin: 390,
        timeZone: "Europe/Istanbul",
      }),
    );
  });
});

describe("ChannelForm", () => {
  const view = {
    channel: "WHATSAPP" as const,
    provider: "twilio",
    status: "CONFIGURED" as const,
    enabled: false,
    verified: true,
    settings: { from: "+15005550006", to: "+905551112233", contentSid: "HX1" },
    secretHints: { accountSid: "••••1111", authToken: "••••abcd" },
    lastTestAt: new Date("2026-12-01T10:00:00Z"),
    lastTestOk: false,
    lastTestError: "twilio:400",
    keyConfigured: false,
  };
  it("saves without resending credentials, tests, enables and clears", async () => {
    m.saveNotificationChannel.mockResolvedValue({ success: true });
    m.testNotificationChannel.mockResolvedValue({ success: true, ok: false, error: "twilio:400" });
    m.setNotificationChannelEnabled.mockResolvedValue({ success: true });
    m.clearNotificationChannel.mockResolvedValue({ success: true });
    renderTr(<ChannelForm view={view} />);
    expect(screen.getByText(tr.adminNotifications.keyMissing)).toBeInTheDocument();
    expect(screen.getByText(/twilio:400/)).toBeInTheDocument();
    expect(screen.getByLabelText(tr.adminNotifications.authToken)).toHaveValue("");
    // Every action runs in one transition and disables all buttons while it is pending, so
    // each click waits for the previous action to settle, as a person would have to.
    const click = async (name: string) => {
      const button = screen.getByRole("button", { name });
      await waitFor(() => expect(button).toBeEnabled());
      fireEvent.click(button);
    };
    await click(tr.adminNotifications.saveChannel);
    await waitFor(() =>
      expect(m.saveNotificationChannel).toHaveBeenCalledWith("WHATSAPP", {
        provider: "twilio",
        settings: { from: "+15005550006", to: "+905551112233", contentSid: "HX1" },
      }),
    );
    await click(tr.adminNotifications.test);
    await waitFor(() =>
      expect(m.toastError).toHaveBeenCalledWith(tr.adminNotifications.testFailed),
    );
    await click(tr.adminNotifications.enable);
    await waitFor(() =>
      expect(m.setNotificationChannelEnabled).toHaveBeenCalledWith("WHATSAPP", true),
    );
    await click(tr.adminNotifications.clear);
    await waitFor(() => expect(m.clearNotificationChannel).toHaveBeenCalledWith("WHATSAPP"));
  });

  it("sends new credentials once", async () => {
    m.saveNotificationChannel.mockResolvedValue({ error: "secretsKeyMissing" });
    renderTr(
      <ChannelForm
        view={{
          ...view,
          channel: "SMS",
          status: "UNCONFIGURED",
          settings: {},
          secretHints: {},
          lastTestAt: null,
        }}
      />,
    );
    fireEvent.change(screen.getByLabelText(tr.adminNotifications.from), {
      target: { value: "+15005550006" },
    });
    fireEvent.change(screen.getByLabelText(tr.adminNotifications.to), {
      target: { value: "+905551112233" },
    });
    fireEvent.change(screen.getByLabelText(tr.adminNotifications.accountSid), {
      target: { value: "AC1" },
    });
    fireEvent.change(screen.getByLabelText(tr.adminNotifications.authToken), {
      target: { value: "secret" },
    });
    fireEvent.click(screen.getByRole("button", { name: tr.adminNotifications.saveChannel }));
    await waitFor(() =>
      expect(m.saveNotificationChannel).toHaveBeenCalledWith("SMS", {
        provider: "twilio",
        settings: { from: "+15005550006", to: "+905551112233" },
        secrets: { accountSid: "AC1", authToken: "secret" },
      }),
    );
    expect(screen.getByLabelText(tr.adminNotifications.authToken)).toHaveValue("");
    await waitFor(() => expect(m.toastError).toHaveBeenCalled());
  });

  it("retries a delivery", async () => {
    m.retryNotificationDelivery.mockResolvedValue({ success: true, status: "SENT" });
    renderTr(<RetryButton id="d1" />);
    fireEvent.click(screen.getByRole("button", { name: tr.adminNotifications.retry }));
    await waitFor(() => expect(m.toastSuccess).toHaveBeenCalledWith("Yeniden denendi: Gönderildi"));
  });
});

describe("review", () => {
  it("offers the decisions of each state", () => {
    expect(decisionsFor({ kind: "post", status: "PENDING_REVIEW" }, false)).toEqual([
      "approve",
      "requestChanges",
      "reject",
    ]);
    expect(decisionsFor({ kind: "post", status: "PUBLISHED" }, false)).toEqual(["archive"]);
    expect(decisionsFor({ kind: "post", status: "ARCHIVED" }, false)).toEqual([]);
    expect(decisionsFor({ kind: "post", status: "ARCHIVED" }, true)).toEqual(["republish"]);
    expect(decisionsFor({ kind: "revision", status: "PENDING_REVIEW" }, true)).toEqual([
      "approve",
      "requestChanges",
      "reject",
    ]);
  });

  it("requires a note to reject and sends the decision", async () => {
    m.reviewPostRevision.mockResolvedValue({ success: true });
    renderTr(
      <ReviewActions
        target={{ kind: "revision", id: "r1", status: "PENDING_REVIEW" }}
        canManage={false}
        title="Yazı"
      />,
    );
    const reject = screen.getByRole("button", { name: tr.adminReview.decisions.reject });
    expect(reject).toBeDisabled();
    expect(screen.queryByRole("button", { name: tr.adminReview.delete })).toBeNull();
    fireEvent.change(screen.getByLabelText(tr.adminReview.note), {
      target: { value: "Kaynak yok" },
    });
    fireEvent.click(reject);
    await waitFor(() =>
      expect(m.reviewPostRevision).toHaveBeenCalledWith("r1", "reject", "Kaynak yok"),
    );
  });

  it("lets an admin delete a post after confirming", async () => {
    m.deleteBlogPost.mockResolvedValue({ success: true });
    m.reviewCommunityPost.mockResolvedValue({ error: "invalidTransition" });
    renderTr(
      <ReviewActions
        target={{ kind: "post", id: "p1", status: "PUBLISHED" }}
        canManage
        title="Yazı"
      />,
    );
    fireEvent.change(screen.getByLabelText(tr.adminReview.note), {
      target: { value: "Kural dışı" },
    });
    fireEvent.click(screen.getByRole("button", { name: tr.adminReview.decisions.archive }));
    await waitFor(() => expect(m.toastError).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button", { name: tr.adminReview.delete }));
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: tr.adminReview.delete }));
    await waitFor(() => expect(m.push).toHaveBeenCalledWith("/tr/admin/blog/review"));
  });

  it("marks added and removed words", () => {
    render(
      <DiffView
        label="Başlık"
        parts={[
          { value: "Eski ", added: false, removed: true },
          { value: "Yeni ", added: true, removed: false },
          { value: "başlık", added: false, removed: false },
        ]}
      />,
    );
    expect(document.querySelector("del")).toHaveTextContent("Eski");
    expect(document.querySelector("ins")).toHaveTextContent("Yeni");
  });
});

describe("user actions", () => {
  it("edits the profile, removes the avatar, bans, unbans and changes the role", async () => {
    m.updateUserProfile.mockResolvedValue({ success: true });
    m.banUser.mockResolvedValue({ success: true });
    m.setUserRole.mockResolvedValue({ success: true });
    m.unbanUser.mockResolvedValue({ success: true });
    renderTr(
      <>
        <ProfileEditForm
          userId="u1"
          hasAvatar
          initial={{ name: "Ali", username: "ali", bio: "", displayNamePreference: "FULL_NAME" }}
        />
        <BanForm userId="u1" banned={false} />
        <RoleForm userId="u1" role="USER" />
      </>,
    );
    fireEvent.change(screen.getByLabelText(tr.adminUsers.bio), { target: { value: "Merhaba" } });
    fireEvent.click(screen.getByRole("button", { name: tr.adminUsers.save }));
    await waitFor(() =>
      expect(m.updateUserProfile).toHaveBeenCalledWith("u1", {
        name: "Ali",
        username: "ali",
        bio: "Merhaba",
        displayNamePreference: "FULL_NAME",
      }),
    );
    const removeAvatar = screen.getByRole("button", { name: tr.adminUsers.removeAvatar });
    await waitFor(() => expect(removeAvatar).toBeEnabled());
    fireEvent.click(removeAvatar);
    await waitFor(() =>
      expect(m.updateUserProfile).toHaveBeenLastCalledWith("u1", { removeAvatar: true }),
    );

    const ban = screen.getByRole("button", { name: tr.adminUsers.ban });
    expect(ban).toBeDisabled();
    fireEvent.change(screen.getByLabelText(tr.adminUsers.until), {
      target: { value: "2027-01-01T10:00" },
    });
    fireEvent.change(screen.getByLabelText(tr.adminUsers.reason), { target: { value: "Spam" } });
    fireEvent.click(ban);
    await waitFor(() =>
      expect(m.banUser).toHaveBeenCalledWith("u1", {
        until: new Date("2027-01-01T10:00").toISOString(),
        reason: "Spam",
      }),
    );

    fireEvent.change(screen.getByLabelText(tr.adminUsers.role), { target: { value: "MODERATOR" } });
    fireEvent.click(screen.getByRole("button", { name: tr.adminUsers.changeRole }));
    await waitFor(() => expect(m.setUserRole).toHaveBeenCalledWith("u1", "MODERATOR"));
    cleanup();

    renderTr(<BanForm userId="u1" banned />);
    fireEvent.click(screen.getByRole("button", { name: tr.adminUsers.unban }));
    await waitFor(() => expect(m.unbanUser).toHaveBeenCalledWith("u1"));
  });

  it("deletes an account with the chosen post handling", async () => {
    m.deleteUserAccount.mockResolvedValue({ success: true });
    renderTr(<DeleteUserForm userId="u1" label="@ali" />);
    fireEvent.click(screen.getByLabelText(tr.adminUsers.deleteModes.remove));
    fireEvent.click(screen.getByRole("button", { name: tr.adminUsers.delete }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("@ali silinsin mi?");
    fireEvent.click(within(dialog).getByRole("button", { name: tr.adminUsers.delete }));
    await waitFor(() =>
      expect(m.deleteUserAccount).toHaveBeenCalledWith("u1", { posts: "remove" }),
    );
    await waitFor(() => expect(m.push).toHaveBeenCalledWith("/tr/admin/users"));
  });
});

describe("moderation lists", () => {
  const author = {
    id: "a1",
    email: "a@example.test",
    name: "Ayşe",
    username: "ayse",
    displayNamePreference: "USERNAME" as const,
  };
  it("hides selected comments in bulk", async () => {
    m.bulkModerateComments.mockResolvedValue({ success: true, count: 2 });
    renderTr(
      <CommentsClient
        comments={[
          {
            id: "c1",
            content: "Bir",
            hidden: false,
            createdAt: new Date(),
            author,
            post: { slug: "s", titleTr: "Yazı", titleEn: null },
          },
          {
            id: "c2",
            content: "İki",
            hidden: true,
            createdAt: new Date(),
            author,
            post: { slug: "s", titleTr: "Yazı", titleEn: null },
          },
        ]}
      />,
    );
    expect(screen.getAllByText("@ayse")).toHaveLength(2);
    const hide = screen.getByRole("button", { name: tr.adminModeration.hide });
    expect(hide).toBeDisabled();
    fireEvent.click(screen.getByLabelText(tr.adminModeration.selectAll));
    fireEvent.click(hide);
    await waitFor(() =>
      expect(m.bulkModerateComments).toHaveBeenCalledWith("hide", { ids: ["c1", "c2"] }),
    );
    await waitFor(() => expect(m.toastSuccess).toHaveBeenCalledWith("2 kayıt güncellendi."));
  });

  it("opens a message, marks it read and deletes selected messages after confirming", async () => {
    m.setContactMessageRead.mockResolvedValue({ success: true });
    m.bulkManageMessages.mockResolvedValue({ success: true, count: 1 });
    const message = {
      id: "m1",
      name: "Veli",
      email: "veli@example.test",
      subject: null,
      message: "Merhaba",
      read: false,
      archivedAt: null,
      createdAt: new Date(),
    };
    renderTr(<ContactsClient messages={[message]} />);
    fireEvent.click(screen.getByRole("button", { name: /Veli/ }));
    expect(screen.getByText("Merhaba")).toBeInTheDocument();
    expect(m.setContactMessageRead).toHaveBeenCalledWith({ id: "m1", read: true });
    fireEvent.click(screen.getByLabelText("Veli seç"));
    fireEvent.click(screen.getByRole("button", { name: tr.adminModeration.delete }));
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: tr.adminModeration.delete }));
    await waitFor(() =>
      expect(m.bulkManageMessages).toHaveBeenCalledWith("delete", { ids: ["m1"] }),
    );
  });
});
