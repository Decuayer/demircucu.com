"use client";

import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Archive, Code2, ExternalLink, Star } from "lucide-react";
import { languageColor } from "@/lib/projects/readme";
import { GithubIcon } from "@/components/icons";
import { getTranslated } from "@/lib/i18n-utils";
import { useParams } from "next/navigation";
import { PageHeader, PageShell } from "@/components/layout/page-header";

import type { getPublishedProjects } from "@/lib/data/projects";
import { TagChips } from "@/components/tags/tag-chips";
import { ProjectCover } from "@/components/projects/project-cover";

export interface ProjectsClientProps {
  projects: Awaited<ReturnType<typeof getPublishedProjects>>;
  /** Active tag filter bar (from the filtered wrapper). */
  filter?: React.ReactNode;
}

export default function ProjectsClient({ projects, filter }: ProjectsClientProps) {
  const t = useTranslations("projects");
  const params = useParams();
  const locale = params.locale as string;

  return (
    <PageShell>
      <PageHeader eyebrow={t("title")} icon={Code2} title={t("title")} />

      {filter}

      {/* Projects grid (animations are per card; the filtered list re-renders in place) */}
      <ul data-testid="project-list" className="grid grid-cols-1 gap-6 md:grid-cols-2">
        {projects.map((project) => {
          const title = getTranslated(project, "title", locale);
          return (
            <li key={project.id} className="reveal">
              {/* One link per card (the title, stretched over the card); the repository and
                  live-site icons and the tag chips sit above it and stay separately clickable. */}
              <article
                data-testid="project-card"
                className="group relative flex h-full flex-col overflow-hidden rounded-xl border border-border bg-card transition-colors hover:border-primary/40"
              >
                <ProjectCover
                  cover={project.cover}
                  title={title}
                  language={project.primaryLanguage}
                  sizes="(min-width: 768px) 50vw, 100vw"
                  className="aspect-video border-b border-border"
                />
                <div className="flex flex-1 flex-col gap-3 p-6">
                  <div className="flex items-start justify-between gap-3">
                    <h2 className="min-w-0 text-h3 break-words">
                      <Link
                        href={`/projects/${project.slug}`}
                        className="group-hover:text-link after:absolute after:inset-0"
                      >
                        {title}
                      </Link>
                    </h2>
                    <div className="relative z-10 -mt-1 -mr-2 flex shrink-0">
                      {project.githubUrl && (
                        <a
                          href={project.githubUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          data-track="github"
                          className="rounded-lg p-2 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                          aria-label={`${t("viewGithub")}: ${title}`}
                        >
                          <GithubIcon aria-hidden className="h-4 w-4" />
                        </a>
                      )}
                      {project.liveUrl && (
                        <a
                          href={project.liveUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          data-track="live"
                          className="rounded-lg p-2 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                          aria-label={`${t("liveSite")}: ${title}`}
                        >
                          <ExternalLink aria-hidden className="h-4 w-4" />
                        </a>
                      )}
                    </div>
                  </div>
                  <p className="line-clamp-3 text-sm text-muted-foreground">
                    {getTranslated(project, "summary", locale)}
                  </p>

                  {/* Repository facts: zero stars are not shown. */}
                  {(project.primaryLanguage || project.stars > 0 || project.isArchived) && (
                    <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
                      {project.primaryLanguage && (
                        <span className="inline-flex items-center gap-2">
                          <span
                            aria-hidden
                            className="h-2.5 w-2.5 rounded-full"
                            style={{ backgroundColor: languageColor(project.primaryLanguage) }}
                          />
                          {project.primaryLanguage}
                        </span>
                      )}
                      {project.stars > 0 && (
                        <span className="inline-flex items-center gap-1">
                          <Star aria-hidden className="h-3.5 w-3.5" />
                          <span className="sr-only">{t("starsLabel")}: </span>
                          {project.stars}
                        </span>
                      )}
                      {project.isArchived && (
                        <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400">
                          <Archive aria-hidden className="h-3.5 w-3.5" />
                          {t("archived")}
                        </span>
                      )}
                    </div>
                  )}

                  <TagChips
                    tags={project.tags}
                    locale={locale}
                    className="mt-auto"
                    chipClassName="text-xs"
                  />
                </div>
              </article>
            </li>
          );
        })}
      </ul>
    </PageShell>
  );
}
