import type { DiffPart } from "@/lib/blog/review";

/**
 * A word diff: removed words struck through on red, added words underlined on green. The marks
 * are `<del>` / `<ins>`, so screen readers announce them too.
 */
export function DiffView({
  parts,
  label,
  lang,
}: {
  parts: DiffPart[];
  label: string;
  lang?: string;
}) {
  const changed = parts.some((part) => part.added || part.removed);
  return (
    <div className="space-y-1">
      <h3 className="text-sm font-semibold">{label}</h3>
      <p
        lang={lang}
        className="rounded-md border border-border/60 bg-background p-3 text-sm leading-relaxed whitespace-pre-wrap"
        data-changed={changed}
      >
        {parts.map((part, index) =>
          part.removed ? (
            <del
              key={index}
              className="bg-destructive/15 text-destructive line-through decoration-2"
            >
              {part.value}
            </del>
          ) : part.added ? (
            <ins key={index} className="bg-success/15 text-success underline decoration-2">
              {part.value}
            </ins>
          ) : (
            <span key={index}>{part.value}</span>
          ),
        )}
      </p>
    </div>
  );
}
