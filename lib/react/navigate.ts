/**
 * A full page load. Used where the root layout changes anyway (switching the locale), so a client
 * navigation saves nothing, and where the URL must arrive exactly as built (path, query and hash).
 * Its own module so tests can replace it.
 */
export function navigateTo(url: string): void {
  window.location.assign(url);
}
