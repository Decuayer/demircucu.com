import { getTranslations } from "next-intl/server";
import { requireUserPage } from "@/lib/auth/guards";
import { SettingsBlock } from "@/components/profile/section";
import { PostWriter } from "@/components/community/post-writer";
import { WriterHeader, writerData } from "@/components/community/writer-page";
import { FormAlert } from "@/components/auth/form-parts";

export default async function NewPostPage({ params }: PageProps<"/[locale]/profile/posts/new">) {
  const { locale } = await params;
  const user = await requireUserPage(locale);
  const [t, te, data] = await Promise.all([
    getTranslations({ locale, namespace: "writer" }),
    getTranslations({ locale, namespace: "errors" }),
    writerData(locale),
  ]);
  return (
    <SettingsBlock title={t("newTitle")}>
      <WriterHeader locale={locale}>
        {!user.emailVerifiedAt && <FormAlert tone="error">{te("emailNotVerified")}</FormAlert>}
      </WriterHeader>
      <PostWriter
        target={{ kind: "new" }}
        language={null}
        initial={{
          title: "",
          excerpt: "",
          content: { type: "doc", content: [] },
          coverPath: null,
          tagIds: [],
        }}
        editable={Boolean(user.emailVerifiedAt)}
        tags={data.tags}
        limits={data.limits}
        tourDone={user.editorTourCompletedAt !== null}
      />
    </SettingsBlock>
  );
}
