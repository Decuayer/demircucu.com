import type { LanguageShare } from "@/lib/projects/readme";

/**
 * GitHub-style language distribution bar with a legend. A single language is one line: a bar
 * filled with one colour reads as an error state (design audit, finding 7).
 */
export function LanguageBar({ shares, label }: { shares: LanguageShare[]; label: string }) {
  if (shares.length === 0) return null;
  if (shares.length === 1) {
    const [only] = shares as [LanguageShare];
    return (
      <p
        data-testid="language-single"
        className="inline-flex items-center gap-2 text-sm text-muted-foreground"
      >
        <span className="sr-only">{label}: </span>
        <span
          aria-hidden
          className="h-2.5 w-2.5 rounded-full"
          style={{ backgroundColor: only.color }}
        />
        <span className="font-medium text-foreground">{only.name}</span>
      </p>
    );
  }
  return (
    <div className="space-y-2">
      <div className="flex h-2 overflow-hidden rounded-full bg-muted" role="img" aria-label={label}>
        {shares.map((s) => (
          <span key={s.name} style={{ width: `${s.percent}%`, backgroundColor: s.color }} />
        ))}
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {shares.map((s) => (
          <li key={s.name} className="inline-flex items-center gap-2">
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: s.color }} />
            <span className="font-medium text-foreground">{s.name}</span>
            {s.percent}%
          </li>
        ))}
      </ul>
    </div>
  );
}
