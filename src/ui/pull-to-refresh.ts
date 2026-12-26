import { spinner } from './components.ts';
import { h, icon, mount } from './dom.ts';

const threshold = 64;
const maxPull = 96;
const slop = 8;

/**
 * Pull down at the top of `page` to run `onRefresh`. The indicator opens just
 * above `body`. Installed iPhone apps have no built-in pull to refresh, and
 * Android's would reload the whole app (turned off in styles.css).
 */
export function pullToRefresh(page: HTMLElement, body: HTMLElement, onRefresh: () => Promise<void>) {
  const indicator = h('div', { class: 'pull-refresh', 'aria-hidden': 'true' }, icon('refresh', 24));
  body.before(indicator);
  let start: { readonly x: number; readonly y: number } | null = null;
  let pulled = 0;
  let busy = false;

  const show = (px: number) => {
    pulled = px;
    indicator.style.height = `${px}px`;
    indicator.classList.toggle('pull-refresh--ready', px >= threshold);
  };
  const release = () => {
    start = null;
    indicator.classList.remove('pull-refresh--pulling');
  };

  page.addEventListener(
    'touchstart',
    (e) => {
      const touch = e.touches[0];
      start = !busy && e.touches.length === 1 && touch && window.scrollY <= 0 ? { x: touch.clientX, y: touch.clientY } : null;
    },
    { passive: true },
  );
  page.addEventListener(
    'touchmove',
    (e) => {
      const touch = e.touches[0];
      if (start === null || touch === undefined) return;
      const dx = Math.abs(touch.clientX - start.x);
      const dy = touch.clientY - start.y;
      if (pulled === 0) {
        if (dy < -slop || dx > Math.max(slop, dy)) start = null; // scrolling or swiping sideways
        if (start === null || dy < slop) return;
        indicator.classList.add('pull-refresh--pulling');
      }
      if (e.cancelable) e.preventDefault();
      show(Math.min(maxPull, Math.max(1, (dy - slop) / 2)));
    },
    { passive: false },
  );
  page.addEventListener('touchcancel', () => {
    if (start === null) return;
    release();
    show(0);
  });
  page.addEventListener('touchend', async () => {
    if (start === null) return;
    const refresh = pulled >= threshold;
    release();
    if (!refresh) return show(0);
    busy = true;
    show(threshold);
    mount(indicator, spinner());
    try {
      await onRefresh();
    } finally {
      busy = false;
      show(0);
      mount(indicator, icon('refresh', 24));
    }
  });
}
