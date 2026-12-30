import { err, ok, type Result } from '../core/error/result.ts';

const messageKey = 'task-sender.refresh-message';

export interface RefreshSteps {
  /** Asks the site for the app page, past every cache. */
  readonly reachSite: () => Promise<boolean>;
  /** Looks for a new version of the service worker. */
  readonly updateApp: () => Promise<unknown>;
  readonly refreshSchedule: () => Promise<Result<unknown>>;
}

/**
 * Gets everything new for the phone: app version, tasks and schedule. The
 * page must be reloaded afterwards; the reload fetches the app and the tasks.
 * Offline it fails without touching anything. Returns the message to show
 * after the reload.
 */
export async function refreshEverything(steps: RefreshSteps): Promise<Result<string>> {
  const online = await steps.reachSite().catch(() => false);
  if (!online) return err('network', "Couldn't refresh the app. Check your connection and try again.");
  const [schedule] = await Promise.all([
    steps.refreshSchedule(),
    // Best effort: the browser also checks by itself.
    steps.updateApp().catch(() => undefined),
  ]);
  return ok(
    schedule.ok
      ? 'The app, tasks and schedule are up to date.'
      : "The app and tasks are up to date, but the latest schedule couldn't be read.",
  );
}

export const browserSteps = {
  reachSite: async () =>
    (await fetch('./index.html', { cache: 'no-store', signal: AbortSignal.timeout(15_000) })).ok,
  updateApp: async () => (await navigator.serviceWorker?.getRegistration())?.update(),
};

/** Restarts the app on the same page and shows `message` there. */
export function reloadWithMessage(message: string): void {
  sessionStorage.setItem(messageKey, message);
  location.reload();
}

/** The message left by `reloadWithMessage`, once. */
export function takeReloadMessage(): string | null {
  const message = sessionStorage.getItem(messageKey);
  sessionStorage.removeItem(messageKey);
  return message;
}
