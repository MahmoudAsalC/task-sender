import { err, ok, type Result } from '../../../core/error/result.ts';
import type { KeyValueStore } from '../../../core/storage/key-value-store.ts';
import { currentRecipientNumber, defaultSettings, type AppSettings, type ThemePreference } from '../domain/settings.ts';

const key = 'task-sender.settings.v1';
const themes: readonly ThemePreference[] = ['system', 'light', 'dark'];

/** Settings in local storage. Unknown or damaged values fall back to defaults. */
export class SettingsRepository {
  private cached: AppSettings;

  private readonly store: KeyValueStore;

  constructor(store: KeyValueStore) {
    this.store = store;
    this.cached = this.read();
  }

  get current(): AppSettings {
    return this.cached;
  }

  save(settings: AppSettings): Result<AppSettings> {
    try {
      this.store.set(key, JSON.stringify(settings));
    } catch {
      return err('storage', 'Could not save settings. Free some space on the phone and try again.');
    }
    this.cached = settings;
    return ok(settings);
  }

  update(patch: Partial<AppSettings>): Result<AppSettings> {
    return this.save({ ...this.cached, ...patch });
  }

  private read(): AppSettings {
    let raw: unknown;
    try {
      raw = JSON.parse(this.store.get(key) ?? 'null');
    } catch {
      return defaultSettings;
    }
    if (typeof raw !== 'object' || raw === null) return defaultSettings;
    const r = raw as Record<string, unknown>;
    const str = (v: unknown) => (typeof v === 'string' && v !== '' ? v : null);
    return {
      recipientNumber: currentRecipientNumber(str(r.recipientNumber)),
      instructorName: str(r.instructorName),
      captionTemplate: str(r.captionTemplate) ?? defaultSettings.captionTemplate,
      theme: themes.includes(r.theme as ThemePreference) ? (r.theme as ThemePreference) : 'system',
      onboardingDone: r.onboardingDone === true,
    };
  }
}
