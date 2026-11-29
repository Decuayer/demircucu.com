import Image from "next/image";
import type { ProjectCover as Cover } from "@/lib/projects/cover";
import { cn } from "@/lib/utils";

/** Two-letter placeholder from a project title ("task-manager-api" → "TM"). */
export function projectInitials(title: string): string {
  const words = title.replace(/[-_]+/g, " ").split(/\s+/).filter(Boolean);
  return (words.length > 1 ? words[0]![0]! + words[1]![0]! : title.slice(0, 2)).toUpperCase();
}

/**
 * Card cover for a project (home page and project list): the admin's image, else the README's
 * first image (lib/data/project-covers.ts), else a neutral placeholder with the initials and the
 * main language. Logos and square images are shown whole; screenshots fill the frame. Decorative
 * (`alt=""`): the card's title names the project.
 */
export function ProjectCover({
  cover,
  title,
  language,
  sizes,
  className,
}: {
  cover: (Cover & { url: string | null }) | null;
  title: string;
  language?: string | null;
  sizes: string;
  className?: string;
}) {
  return (
    <div data-testid="project-cover" className={cn("relative overflow-hidden bg-muted", className)}>
      {cover?.url ? (
        <Image
          src={cover.url}
          alt=""
          fill
          sizes={sizes}
          className={cover.fit === "contain" ? "object-contain p-8" : "object-cover"}
          {...(cover.blurDataUrl && cover.fit === "cover"
            ? { placeholder: "blur" as const, blurDataURL: cover.blurDataUrl }
            : {})}
        />
      ) : (
        <div aria-hidden className="flex h-full w-full flex-col items-center justify-center gap-2">
          <span className="text-4xl font-bold tracking-tight text-muted-foreground">
            {projectInitials(title)}
          </span>
          {language && <span className="text-xs text-muted-foreground">{language}</span>}
        </div>
      )}
    </div>
  );
}
