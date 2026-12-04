import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { requireUserPage } from "@/lib/auth/guards";
import { ownPostForEditing } from "@/lib/blog/author";
import { Badge } from "@/components/ui/badge";
import { SettingsBlock } from "@/components/profile/section";
import { PostWriter } from "@/components/community/post-writer";
import { WriterHeader, writerData } from "@/components/community/writer-page";
import { StartRevisionButton, WithdrawButton } from "@/components/community/writer-state";
import { Link } from "@/i18n/navigation";

/**
 * The editor for one of the author's posts: the draft itself, or the open revision of a
 * published post. Someone else's post is a 404, like a missing one.
 */
export default async function EditPostPage({ params }: PageProps<"/[locale]/profile/posts/[id]">) {
  const { locale, id } = await params;
  const user = await requireUserPage(locale);
  const post = await ownPostForEditing(user.id, id);
  if (!post) notFound();
  const [t, tp, data] = await Promise.all([
    getTranslations({ locale, namespace: "writer" }),
    getTranslations({ locale, namespace: "myPosts" }),
    writerData(locale),
  ]);
  const target = post.target;
  const title =
    target?.kind === "revision" ? t("revisionTitle", { number: target.number }) : t("editTitle");
  const status = target?.status ?? post.postStatus;

  return (
    <SettingsBlock title={title}>
      <WriterHeader locale={locale} title={post.content.title || tp("untitled")}>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline">{tp(`status.${post.postStatus}`)}</Badge>
          {target?.kind === "revision" && (
            <Badge variant="secondary">
              {tp("revision", { number: target.number, status: tp(`status.${target.status}`) })}
            </Badge>
          )}
          {post.postStatus === "PUBLISHED" && (
            <Link href={`/blog/${post.slug}`} className="text-sm text-link hover:underline">
              {tp("view")}
            </Link>
          )}
        </div>
        {post.reviewNote && (
          <p className="rounded-md border border-border/60 bg-muted/40 p-2 text-sm">
            <span className="font-medium">{tp("reviewNote")}: </span>
            {post.reviewNote}
          </p>
        )}
        {target === null && post.postStatus === "PUBLISHED" && (
          <div className="space-y-2">
            <p className="text-sm text-muted-foreground">{t("startRevisionHint")}</p>
            <StartRevisionButton postId={post.postId} />
          </div>
        )}
        {status === "PENDING_REVIEW" && target && (
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-sm text-muted-foreground">{t("pendingHint")}</p>
            <WithdrawButton kind={target.kind} id={target.id} />
          </div>
        )}
        {target && !target.editable && status !== "PENDING_REVIEW" && (
          <p className="text-sm text-muted-foreground">
            {t("readOnly", { status: tp(`status.${status}`) })}
          </p>
        )}
      </WriterHeader>
      <PostWriter
        target={target ? { kind: target.kind, id: target.id } : { kind: "post", id: post.postId }}
        language={post.language}
        initial={{
          title: post.content.title,
          excerpt: post.content.excerpt,
          content: post.content.content,
          coverPath: post.content.coverPath,
          tagIds: post.content.tagIds,
        }}
        editable={Boolean(target?.editable)}
        tags={data.tags}
        limits={data.limits}
        tourDone={user.editorTourCompletedAt !== null}
      />
    </SettingsBlock>
  );
}
