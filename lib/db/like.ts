/**
 * Search text for Prisma's `contains` filter, which wraps the value in `%...%` but does not
 * escape it: `%`, `_` and the escape character itself (Postgres' default escape is the
 * backslash) are escaped here, so "%" or "_" typed into a search box are matched literally
 * instead of matching everything.
 */
export function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, (char) => `\\${char}`);
}
