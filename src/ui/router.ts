/**
 * Hash router (`#/history`), so the app works from any GitHub Pages
 * sub-path and as an installed app without server rewrites.
 */
export type Page = (params: readonly string[]) => HTMLElement | Promise<HTMLElement>;

interface Route {
  readonly pattern: RegExp;
  readonly page: Page;
}

const routes: Route[] = [];
let outlet: HTMLElement | null = null;
let guard: (path: string) => string | null = () => null;
let renderId = 0;

export function route(pattern: RegExp, page: Page) {
  routes.push({ pattern, page });
}

/** Returns a path to redirect to, or null to continue. */
export function setGuard(fn: (path: string) => string | null) {
  guard = fn;
}

export const currentPath = (): string => decodeURI(location.hash.slice(1)) || '/';

/** Builds a path from segments, each URL-encoded. */
export const path = (...segments: string[]): string => '/' + segments.map(encodeURIComponent).join('/');

/** How many in-app pages are behind this one (kept in history.state). */
const depth = (): number => (history.state as { depth?: number } | null)?.depth ?? 0;

export function navigate(to: string, { replace = false } = {}) {
  const hash = '#' + to;
  if (replace) history.replaceState({ depth: depth() }, '', hash);
  else if (location.hash !== hash) history.pushState({ depth: depth() + 1 }, '', hash);
  void render();
}

/** Goes back inside the app; to My Groups when opened on a deep link. */
export function back() {
  if (depth() > 0) history.back();
  else navigate('/', { replace: true });
}

export function start(el: HTMLElement) {
  outlet = el;
  window.addEventListener('popstate', () => void render());
  void render();
}

export async function render() {
  if (outlet === null) return;
  const raw = location.hash.slice(1) || '/';
  const redirect = guard(raw);
  if (redirect !== null && redirect !== raw) {
    navigate(redirect, { replace: true });
    return;
  }
  const id = ++renderId;
  for (const r of routes) {
    const m = r.pattern.exec(raw);
    if (m === null) continue;
    const page = await r.page(m.slice(1).map(decodeURIComponent));
    if (id !== renderId) return; // a newer navigation won
    outlet.replaceChildren(page);
    window.scrollTo(0, 0);
    return;
  }
  navigate('/', { replace: true });
}
