import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { renderReadme } from "../../lib/github/readme/render";
import { adminClient, sql } from "./supabase";

/**
 * A published GitHub project with a rendered README and one mirrored PDF, for specs that need the
 * project page and the PDF viewer. Each call is unique (parallel tests never share rows or
 * files); `cleanup` removes everything it created.
 */

/** One-page PDF with a line of text (pdf.js rebuilds the cross-reference table). */
export const PDF = Buffer.from(
  [
    "%PDF-1.4",
    "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj",
    "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj",
    "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj",
    "4 0 obj << /Length 44 >> stream",
    "BT /F1 18 Tf 40 100 Td (E2E document) Tj ET",
    "endstream endobj",
    "5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj",
    "trailer << /Root 1 0 R >>",
    "%%EOF",
  ].join("\n"),
);

const README = `# Demo repository

> [!WARNING]
> Experimental.

\`\`\`mermaid
flowchart LR
  Call --> Triage --> Dispatch
\`\`\`

\`\`\`ts
export const answer: number = 42;
\`\`\`

Read the [design report](docs/report.pdf).
`;

/** Collects CSP violations reported on the console (page and its workers). */
export function watchCsp(page: Page): string[] {
  const violations: string[] = [];
  page.on("console", (m) => {
    if (/Content Security Policy|Refused to/i.test(m.text())) violations.push(m.text());
  });
  return violations;
}

/**
 * Last push 22:34 UTC: already the next day in Istanbul. Server (UTC) and browser must still
 * print the same date (hydration).
 */
const PUSHED_AT = "2026-01-24T22:34:58Z";

/** A published GitHub project with a rendered README and one mirrored PDF (default: one page of text). */
export async function seedGithubProject(pdf: Buffer = PDF) {
  const storage = adminClient().storage;
  const { error: bucketError } = await storage.createBucket("media", { public: true });
  if (bucketError && !/exists/i.test(bucketError.message)) throw bucketError;

  // Unique per call: tests in this file run in parallel and must not share rows or files.
  const stamp = randomUUID().slice(0, 8);
  const slug = `e2e-github-${stamp}`;
  const pdfPath = `github/e2e-${stamp}/report.pdf`;
  const upload = await storage
    .from("media")
    .upload(pdfPath, pdf, { contentType: "application/pdf", upsert: true });
  if (upload.error) throw upload.error;

  const [media] = await sql<{ id: string }>(
    `INSERT INTO public."MediaFile" (id, name, type, size, path, source, "repoFullName", "contentHash")
     VALUES (gen_random_uuid()::text, 'report.pdf', 'application/pdf', $1, $2, 'GITHUB', 'Decuayer/e2e', $3)
     RETURNING id`,
    [pdf.length, pdfPath, `e2e-${stamp}`],
  );
  const [project] = await sql<{ id: string }>(
    `INSERT INTO public."Project" (id, slug, source, "githubFullName", "githubDescription", "primaryLanguage",
       languages, stars, published, "syncStatus", "pushedAt", "updatedAt")
     VALUES (gen_random_uuid()::text, $1, 'GITHUB', 'Decuayer/e2e-demo', 'Demo from GitHub', 'TypeScript',
       '{"TypeScript": 900, "CSS": 100}', 7, false, 'OK', $2, now())
     RETURNING id`,
    [slug, PUSHED_AT],
  );
  const [doc] = await sql<{ id: string }>(
    `INSERT INTO public."ProjectDocument" (id, "projectId", title, "repoPath", "mediaFileId", "htmlUrl", "mimeType", size, sha, "updatedAt")
     VALUES (gen_random_uuid()::text, $1, 'Design report', 'docs/report.pdf', $2,
       'https://github.com/Decuayer/e2e-demo/blob/main/docs/report.pdf', 'application/pdf', $3, 'sha', now())
     RETURNING id`,
    [project!.id, media!.id, pdf.length],
  );
  const rendered = await renderReadme(
    README,
    { owner: "Decuayer", repo: "e2e-demo", branch: "main", readmePath: "README.md" },
    async () => ({
      images: new Map(),
      documents: new Map([["docs/report.pdf", `/projects/${slug}/docs/${doc!.id}`]]),
    }),
  );
  // Published last, in one statement with the README: a parallel test on /projects would
  // otherwise prefetch (and cache) the page while it is still half written.
  await sql(
    `UPDATE public."Project" SET "readmeHtml" = $1, "readmeVersion" = 1, published = true WHERE id = $2`,
    [rendered.html, project!.id],
  );

  const cleanup = async () => {
    await sql(`DELETE FROM public."Project" WHERE id = $1`, [project!.id]);
    await sql(`DELETE FROM public."MediaFile" WHERE id = $1`, [media!.id]);
    await storage.from("media").remove([pdfPath]);
  };
  return { slug, docId: doc!.id, cleanup };
}
