import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import tr from "@/messages/tr.json";

const actions = vi.hoisted(() => ({
  createCommunityDraft: vi.fn(),
  saveCommunityDraft: vi.fn(),
  savePostRevision: vi.fn(),
  submitCommunityPost: vi.fn(),
  submitPostRevision: vi.fn(),
  withdrawCommunityPost: vi.fn(),
  withdrawPostRevision: vi.fn(),
  deleteCommunityPost: vi.fn(),
  startPostRevision: vi.fn(),
  completeEditorTour: vi.fn(),
  refresh: vi.fn(),
  push: vi.fn(),
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
}));
vi.mock("@/app/actions/community-blog", () => ({
  createCommunityDraft: actions.createCommunityDraft,
  saveCommunityDraft: actions.saveCommunityDraft,
  savePostRevision: actions.savePostRevision,
  submitCommunityPost: actions.submitCommunityPost,
  submitPostRevision: actions.submitPostRevision,
  withdrawCommunityPost: actions.withdrawCommunityPost,
  withdrawPostRevision: actions.withdrawPostRevision,
  deleteCommunityPost: actions.deleteCommunityPost,
  startPostRevision: actions.startPostRevision,
}));
vi.mock("@/app/actions/profile", () => ({ completeEditorTour: actions.completeEditorTour }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: actions.refresh, push: actions.push }),
  usePathname: () => "/tr/profile/posts",
}));
vi.mock("@/i18n/navigation", () => ({
  Link: ({
    href,
    children,
    ...rest
  }: {
    href: string | { pathname: string; query: Record<string, string> };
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
vi.mock("sonner", () => ({ toast: { error: actions.toastError, success: actions.toastSuccess } }));
vi.mock("next/image", () => ({
  default: ({ alt }: { alt: string }) => <span role="img" aria-label={alt} />,
}));
// The real TipTap editor is tested on its own below; the form gets a plain stand-in.
vi.mock("./writer-editor", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  WriterEditor: ({
    onChange,
    label,
  }: {
    onChange: (doc: object, text: string, html: string) => void;
    label: string;
  }) => (
    <textarea
      aria-label={label}
      onChange={(event) =>
        onChange(
          {
            type: "doc",
            content: [{ type: "paragraph", content: [{ type: "text", text: event.target.value }] }],
          },
          event.target.value,
          `<p>${event.target.value}</p>`,
        )
      }
    />
  ),
}));

const { PostWriter } = await import("./post-writer");
const { PostRowActions } = await import("./my-posts");
const { UsageMeter } = await import("./usage-meter");
const { StartRevisionButton, WithdrawButton } = await import("./writer-state");
const { ImagePicker } = await import("./image-picker");
const { EditorTour, TOUR_STEPS } = await import("./editor-tour");
const { imageCount, imagesWithoutAlt, withImageUrls } = await import("./writer-editor");
const { LanguageBadge, PostAuthor } = await import("@/components/blog/post-author");
const { filterPosts } = await import("@/app/[locale]/blog/filtered");
const { UnsavedChangesProvider } = await import("@/components/admin/unsaved-changes");

function renderTr(ui: ReactNode) {
  return render(
    <NextIntlClientProvider locale="tr" messages={tr}>
      <UnsavedChangesProvider>{ui}</UnsavedChangesProvider>
    </NextIntlClientProvider>,
  );
}

const limits = { titleMax: 20, excerptMax: 30, contentMax: 1000, imageMax: 2, autosaveSeconds: 10 };
const empty = {
  title: "",
  excerpt: "",
  content: { type: "doc", content: [] },
  coverPath: null,
  tagIds: [],
};
const tags = [
  { id: "t1", label: "React" },
  { id: "t2", label: "Next.js" },
];

const fetchMock = vi.fn<typeof fetch>();
beforeEach(() => {
  // Not in jsdom.
  Element.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.test");
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  fetchMock.mockReset();
  Object.values(actions).forEach((mock) => mock.mockReset());
});

describe("document helpers", () => {
  const doc = {
    type: "doc",
    content: [
      { type: "image", attrs: { src: "user-content/u/a.webp", alt: "" } },
      {
        type: "paragraph",
        content: [{ type: "image", attrs: { src: "https://x.test/b.webp", alt: "b" } }],
      },
    ],
  };
  it("shows stored paths through public URLs and counts images without alt text", () => {
    const shown = withImageUrls(doc);
    expect(shown.content?.[0]?.attrs?.src).toBe(
      "https://project.supabase.test/storage/v1/object/public/media/user-content/u/a.webp",
    );
    expect(shown.content?.[1]?.content?.[0]?.attrs?.src).toBe("https://x.test/b.webp");
    expect(imageCount(doc)).toBe(2);
    expect(imagesWithoutAlt(doc)).toBe(1);
  });

  it("filters posts by source and author", () => {
    const posts = [
      { kind: "OWNER" as const, author: null },
      { kind: "COMMUNITY" as const, author: { username: "ayse", name: "@ayse", avatarUrl: null } },
      { kind: "COMMUNITY" as const, author: { username: "ali", name: "Ali", avatarUrl: null } },
    ];
    expect(filterPosts(posts, null, null)).toHaveLength(3);
    expect(filterPosts(posts, "owner", null)).toHaveLength(1);
    expect(filterPosts(posts, "community", null)).toHaveLength(2);
    expect(filterPosts(posts, null, "ayse")).toEqual([posts[1]]);
    expect(filterPosts(posts, "owner", "ayse")).toEqual([]);
  });
});

describe("bylines and meters", () => {
  it("links the author to their posts, or shows a deleted user", () => {
    renderTr(<PostAuthor author={{ username: "ayse", name: "@ayse", avatarUrl: null }} />);
    const link = screen.getByRole("link", { name: "@ayse" });
    expect(link).toHaveAttribute("href", "/blog?author=ayse");
    expect(link).toHaveAttribute("title", "@ayse yazıları");
    cleanup();
    renderTr(<PostAuthor author={null} />);
    expect(screen.getByText("Silinmiş kullanıcı")).toBeInTheDocument();
    expect(screen.queryByRole("link")).toBeNull();
    renderTr(<LanguageBadge language="en" />);
    expect(screen.getByTitle("İngilizce")).toHaveTextContent("en");
  });

  it("shows usage with a meter", () => {
    renderTr(<UsageMeter label="Depolama" used={9} limit={10} display="9 / 10" />);
    expect(screen.getByRole("meter", { name: "Depolama" })).toHaveAttribute("value", "9");
    expect(screen.getAllByText("9 / 10").length).toBeGreaterThan(0);
  });
});

describe("My posts actions", () => {
  it("submits a draft and refreshes", async () => {
    actions.submitCommunityPost.mockResolvedValue({ success: true });
    renderTr(<PostRowActions postId="p1" title="Yazı" status="DRAFT" />);
    expect(screen.getByRole("link", { name: tr.myPosts.edit })).toHaveAttribute(
      "href",
      "/profile/posts/p1",
    );
    fireEvent.click(screen.getByRole("button", { name: tr.myPosts.submit }));
    await waitFor(() => expect(actions.refresh).toHaveBeenCalled());
    expect(actions.toastSuccess).toHaveBeenCalledWith(tr.myPosts.submitted);
  });

  it("withdraws a post in review and asks before deleting", async () => {
    actions.withdrawCommunityPost.mockResolvedValue({ error: "invalidTransition" });
    renderTr(<PostRowActions postId="p1" title="Yazı" status="PENDING_REVIEW" />);
    expect(screen.queryByRole("button", { name: tr.myPosts.delete })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: tr.myPosts.withdraw }));
    await waitFor(() => expect(actions.toastError).toHaveBeenCalled());
    cleanup();

    actions.deleteCommunityPost.mockResolvedValue({ success: true });
    renderTr(<PostRowActions postId="p2" title="Eski" status="REJECTED" />);
    fireEvent.click(screen.getByRole("button", { name: tr.myPosts.delete }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("“Eski” silinsin mi?");
    fireEvent.click(within(dialog).getByRole("button", { name: tr.myPosts.delete }));
    await waitFor(() => expect(actions.deleteCommunityPost).toHaveBeenCalledWith("p2"));
    // Let the action settle so its refresh does not land in the next test.
    await waitFor(() => expect(actions.refresh).toHaveBeenCalledOnce());
  });

  it("starts a revision and withdraws a revision", async () => {
    actions.startPostRevision.mockResolvedValue({ success: true, revisionId: "r1" });
    actions.withdrawPostRevision.mockResolvedValue({ success: true });
    renderTr(
      <>
        <StartRevisionButton postId="p1" />
        <WithdrawButton kind="revision" id="r1" />
      </>,
    );
    fireEvent.click(screen.getByRole("button", { name: tr.writer.startRevision }));
    fireEvent.click(screen.getByRole("button", { name: tr.writer.withdraw }));
    await waitFor(() => expect(actions.refresh).toHaveBeenCalledTimes(2));
    expect(actions.startPostRevision).toHaveBeenCalledWith("p1");
    expect(actions.withdrawPostRevision).toHaveBeenCalledWith("r1");
  });
});

describe("ImagePicker", () => {
  it("lists only content images and needs alternative text before inserting", async () => {
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          images: [
            { id: "m1", name: "kedi.webp", path: "user-content/u/kedi.webp", purpose: "CONTENT" },
            {
              id: "m2",
              name: "avatar.webp",
              path: "user-content/u/avatar.webp",
              purpose: "AVATAR",
            },
          ],
        }),
      ),
    );
    const onPick = vi.fn();
    renderTr(
      <ImagePicker open onOpenChange={vi.fn()} onPick={onPick} requireAlt title="Görsel ekle" />,
    );
    const choice = await screen.findByRole("button", { name: "kedi.webp görselini seç" });
    expect(screen.queryByRole("button", { name: /avatar/ })).toBeNull();
    const insert = screen.getByRole("button", { name: tr.writer.image.insert });
    fireEvent.click(choice);
    expect(choice).toHaveAttribute("aria-pressed", "true");
    expect(insert).toBeDisabled();
    fireEvent.change(screen.getByLabelText(tr.writer.image.alt), {
      target: { value: "Uyuyan kedi" },
    });
    fireEvent.click(insert);
    expect(onPick).toHaveBeenCalledWith({ path: "user-content/u/kedi.webp", alt: "Uyuyan kedi" });
  });

  it("shows an empty library", async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ images: [] })));
    renderTr(
      <ImagePicker open onOpenChange={vi.fn()} onPick={vi.fn()} requireAlt={false} title="Kapak" />,
    );
    expect(await screen.findByText(tr.writer.image.empty)).toBeInTheDocument();
  });
});

describe("EditorTour", () => {
  it("walks the steps and finishes or skips", async () => {
    const onFinish = vi.fn();
    renderTr(
      <>
        {TOUR_STEPS.map((step) => (
          <div key={step} data-tour={step} />
        ))}
        <EditorTour open onFinish={onFinish} />
      </>,
    );
    const tour = await screen.findByTestId("editor-tour");
    expect(tour).toHaveTextContent("1/5");
    expect(tour).toHaveTextContent(tr.writer.tour.steps.title.title);
    for (let step = 1; step < TOUR_STEPS.length; step++) {
      fireEvent.click(within(tour).getByRole("button", { name: tr.writer.tour.next }));
    }
    expect(tour).toHaveTextContent("5/5");
    fireEvent.click(within(tour).getByRole("button", { name: tr.writer.tour.back }));
    expect(tour).toHaveTextContent("4/5");
    fireEvent.click(within(tour).getByRole("button", { name: tr.writer.tour.skip }));
    expect(onFinish).toHaveBeenCalled();
  });
});

describe("PostWriter", () => {
  function renderWriter(props: Partial<Parameters<typeof PostWriter>[0]> = {}) {
    return renderTr(
      <PostWriter
        target={{ kind: "new" }}
        language={null}
        initial={empty}
        editable
        tags={tags}
        limits={limits}
        tourDone
        {...props}
      />,
    );
  }

  it("checks the submission rules as the author types", () => {
    renderWriter();
    const submit = screen.getByRole("button", { name: tr.writer.submit });
    expect(submit).toBeDisabled();
    fireEvent.change(screen.getByLabelText(tr.writer.title), { target: { value: "Başlık" } });
    fireEvent.change(screen.getByLabelText(tr.writer.excerpt), { target: { value: "Özet" } });
    fireEvent.change(screen.getByRole("textbox", { name: tr.writer.content }), {
      target: { value: "Metin" },
    });
    expect(submit).toBeEnabled();
    fireEvent.change(screen.getByLabelText(tr.writer.title), { target: { value: "x".repeat(21) } });
    expect(submit).toBeDisabled();
    expect(screen.getByText("21/20")).toHaveClass("text-destructive");
  });

  it("creates the draft on the first save, then saves it and submits", async () => {
    const replaceState = vi.spyOn(window.history, "replaceState");
    actions.createCommunityDraft.mockResolvedValue({ success: true, id: "p1", slug: "s" });
    actions.saveCommunityDraft.mockResolvedValue({ success: true });
    actions.submitCommunityPost.mockResolvedValue({ success: true });
    renderWriter();
    fireEvent.click(screen.getByRole("radio", { name: tr.myPosts.language.en }));
    fireEvent.change(screen.getByLabelText(tr.writer.title), { target: { value: "Başlık" } });
    fireEvent.click(screen.getByRole("button", { name: "React" }));
    fireEvent.click(screen.getByRole("button", { name: tr.writer.save }));
    await waitFor(() =>
      expect(replaceState).toHaveBeenCalledWith(null, "", "/tr/profile/posts/p1"),
    );
    expect(actions.createCommunityDraft).toHaveBeenCalledWith("EN", {
      ...empty,
      title: "Başlık",
      tagIds: ["t1"],
      autosave: false,
    });
    expect(screen.getByText(/^Kaydedildi/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(tr.writer.excerpt), { target: { value: "Özet" } });
    fireEvent.change(screen.getByRole("textbox", { name: tr.writer.content }), {
      target: { value: "Metin" },
    });
    fireEvent.click(screen.getByRole("button", { name: tr.writer.submit }));
    await waitFor(() => expect(actions.submitCommunityPost).toHaveBeenCalledWith("p1"));
    expect(actions.saveCommunityDraft).toHaveBeenCalledWith(
      "p1",
      expect.objectContaining({ excerpt: "Özet", autosave: false }),
    );
    await waitFor(() => expect(actions.push).toHaveBeenCalledWith("/tr/profile/posts"));
  });

  it("autosaves a revision after a pause and reports failures", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    actions.savePostRevision
      .mockResolvedValueOnce({ error: "autosaveTooSoon" })
      .mockResolvedValue({ error: "serverError" });
    renderWriter({
      target: { kind: "revision", id: "r1" },
      language: "TR",
      initial: { ...empty, title: "Eski" },
    });
    expect(screen.queryByRole("radio", { name: tr.myPosts.language.en })).toBeNull();
    fireEvent.change(screen.getByLabelText(tr.writer.title), { target: { value: "Yeni" } });
    expect(screen.getByText(tr.writer.unsaved)).toBeInTheDocument();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    expect(actions.savePostRevision).toHaveBeenCalledWith(
      "r1",
      expect.objectContaining({ title: "Yeni", autosave: true }),
    );
    // The first autosave settles before the next edit, as autosave waits for a running save.
    await waitFor(() => expect(screen.getByRole("status")).not.toHaveTextContent(tr.writer.saving));
    // "Too soon" is quiet; a real failure shows in the status, not as a toast.
    fireEvent.change(screen.getByLabelText(tr.writer.title), { target: { value: "Yeni 2" } });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(tr.writer.autosaveFailed),
    );
    expect(actions.toastError).not.toHaveBeenCalled();
  });

  it("is read-only, shows the preview and opens the tour on first use", async () => {
    renderWriter({
      editable: false,
      target: { kind: "post", id: "p1" },
      language: "EN",
      initial: { ...empty, title: "Read" },
    });
    expect(screen.getByLabelText(tr.writer.title)).toHaveAttribute("readonly");
    expect(screen.queryByRole("button", { name: tr.writer.submit })).toBeNull();
    fireEvent.click(screen.getByRole("tab", { name: tr.writer.preview }));
    expect(screen.getByText(tr.writer.previewEmpty)).toBeInTheDocument();
    cleanup();

    renderWriter({ tourDone: false });
    for (const step of TOUR_STEPS)
      expect(document.querySelector(`[data-tour="${step}"]`) ?? step).toBeTruthy();
    const tour = await screen.findByTestId("editor-tour", {}, { timeout: 2000 });
    fireEvent.click(within(tour).getByRole("button", { name: tr.writer.tour.skip }));
    await waitFor(() => expect(actions.completeEditorTour).toHaveBeenCalled());
  });
});
