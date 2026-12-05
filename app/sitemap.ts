import type { MetadataRoute } from "next";
import { cacheLife, cacheTag } from "next/cache";
import { routing } from "@/i18n/routing";
import { getPathname } from "@/i18n/navigation";
import { CacheTags } from "@/lib/cache/tags";
import { getAppUrl } from "@/lib/env/app-url";
import { X_DEFAULT_LOCALE } from "@/lib/seo/metadata";
import { getPublishedExperienceIds } from "@/lib/data/experiences";
import { getPublishedPostSitemapEntries } from "@/lib/data/posts";
import { getPublishedProjectSlugs } from "@/lib/data/projects";
import { getSkillSlugs } from "@/lib/data/skills";

interface SitemapPath {
  href: string;
  /** Single-language content (community posts): listed under this locale only. */
  locale: "tr" | "en" | null;
}

/** Published content only (unknown or draft slugs never appear; see e2e/smoke.spec.ts). */
async function sitemapPaths(): Promise<SitemapPath[]> {
  "use cache: remote";
  cacheTag(CacheTags.projects, CacheTags.experiences, CacheTags.posts, CacheTags.tags);
  cacheLife("hours");
  const [projects, experiences, posts, skills] = await Promise.all([
    getPublishedProjectSlugs(),
    getPublishedExperienceIds(),
    getPublishedPostSitemapEntries(),
    getSkillSlugs(),
  ]);
  const both = (href: string): SitemapPath => ({ href, locale: null });
  return [
    ...[
      "/",
      "/about",
      "/experience",
      "/projects",
      "/blog",
      "/skills",
      "/contact",
      "/privacy",
      ...projects.map((slug) => `/projects/${slug}`),
      ...experiences.map((id) => `/experience/${id}`),
      ...skills.map((slug) => `/skills/${slug}`),
    ].map(both),
    ...posts.map((post) => ({ href: `/blog/${post.slug}`, locale: post.locale })),
  ];
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = getAppUrl();
  const paths = await sitemapPaths();
  const at = (locale: string, href: string) =>
    new URL(getPathname({ locale, href }), base).toString();
  return paths.map(({ href, locale }) =>
    locale
      ? {
          url: at(locale, href),
          alternates: { languages: { [locale]: at(locale, href), "x-default": at(locale, href) } },
        }
      : {
          url: new URL(getPathname({ locale: routing.defaultLocale, href }), base).toString(),
          alternates: {
            languages: {
              ...Object.fromEntries(
                routing.locales.map((locale) => [
                  locale,
                  new URL(getPathname({ locale, href }), base).toString(),
                ]),
              ),
              "x-default": new URL(
                getPathname({ locale: X_DEFAULT_LOCALE, href }),
                base,
              ).toString(),
            },
          },
        },
  );
}
