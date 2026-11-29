import "server-only";
import { prisma } from "@/lib/prisma";
import { mediaPathFromUrl, mediaUrl } from "@/lib/media/url";
import { firstReadmeImagePath, pickCover, type CoverMedia } from "@/lib/projects/cover";

/**
 * Cover images for project cards (home page and project list): the admin's image, else the
 * README's first real image, with the stored size and blur placeholder of the mirrored file.
 * Callers pass rows that include `readmeHtml`; it is dropped from the result.
 */
export async function withCovers<
  T extends { id: string; logoPath: string | null; readmeHtml: string | null },
>(rows: T[]) {
  const readmePaths = new Map(
    rows.map((row) => [
      row.id,
      firstReadmeImagePath(row.readmeHtml, (url) => mediaPathFromUrl(url)),
    ]),
  );
  const paths = rows
    .flatMap((row) => [row.logoPath, readmePaths.get(row.id)])
    .filter((path): path is string => !!path);
  const files = paths.length
    ? await prisma.mediaFile.findMany({
        where: { path: { in: paths } },
        select: { path: true, width: true, height: true, blurDataUrl: true },
      })
    : [];
  const media = new Map<string, CoverMedia>(files.map((file) => [file.path, file]));
  return rows.map(({ readmeHtml: _readme, ...row }) => {
    const cover = pickCover(row.logoPath, readmePaths.get(row.id) ?? null, media);
    return { row, cover: cover && { ...cover, url: mediaUrl(cover.path) } };
  });
}
