/**
 * Community fixtures for E2E, created before the build (the blog list is prerendered): an
 * onboarded writer who shows by username, and one published English community post.
 */
import { adminClient, sql } from "../helpers/supabase";

export const WRITER = {
  email: "e2e-writer@example.test",
  password: "E2e-Writer-Pass-1",
  username: "e2e.writer",
  name: "Hidden Fullname",
};
export const COMMUNITY_POST = { slug: "community-hello", title: "Hello from the community" };

export async function seedCommunity(): Promise<void> {
  const admin = adminClient();
  const existing = await sql<{ id: string }>(`SELECT id FROM auth.users WHERE email = $1`, [
    WRITER.email,
  ]);
  let id = existing[0]?.id;
  if (id) {
    await admin.auth.admin.updateUserById(id, {
      password: WRITER.password,
      app_metadata: { onboarded: true },
    });
  } else {
    const { data, error } = await admin.auth.admin.createUser({
      email: WRITER.email,
      password: WRITER.password,
      email_confirm: true,
      user_metadata: { name: WRITER.name },
      app_metadata: { onboarded: true },
    });
    if (error || !data.user) throw error ?? new Error("could not create the writer");
    id = data.user.id;
  }
  await sql(
    `UPDATE public."Profile" SET username = $2, name = $3, "displayNamePreference" = 'USERNAME',
       "usernameConfirmedAt" = now(), "onboardingCompletedAt" = now(), "emailVerifiedAt" = now(),
       "editorTourCompletedAt" = NULL
     WHERE id = $1`,
    [id, WRITER.username, WRITER.name],
  );
  // Posts the writer created in earlier runs go; the published fixture is recreated.
  await sql(`DELETE FROM public."BlogPost" WHERE "authorId" = $1`, [id]);
  await sql(
    `INSERT INTO public."BlogPost"
       (id, slug, kind, language, status, published, "titleEn", "excerptEn", "contentEn", "authorId",
        "publishedAt", "createdAt", "updatedAt")
     VALUES ('e2e-community-post', $1, 'COMMUNITY', 'EN', 'PUBLISHED', true, $2,
       'A post written by a member.', '<p>Written by a member of the community.</p>', $3, now(), now(), now())`,
    [COMMUNITY_POST.slug, COMMUNITY_POST.title, id],
  );
}
