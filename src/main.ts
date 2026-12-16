import './styles.css';

import { requestPersistentStorage } from './app/install.ts';
import { settings } from './app/services.ts';
import { historyPage } from './features/history/presentation/history-page.ts';
import { onboardingPage } from './features/onboarding/onboarding-page.ts';
import { myGroupsPage } from './features/schedule/presentation/my-groups-page.ts';
import { sendPage } from './features/sending/presentation/send-page.ts';
import { captionTemplatePage } from './features/settings/presentation/caption-template-page.ts';
import { settingsPage } from './features/settings/presentation/settings-page.ts';
import { taskPickerPage } from './features/tasks/presentation/task-picker-page.ts';
import { route, setGuard, start } from './ui/router.ts';
import { applyTheme } from './ui/theme.ts';

applyTheme(settings().theme);
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => applyTheme(settings().theme));

route(/^\/$/, myGroupsPage);
route(/^\/group\/([^/]+)$/, taskPickerPage);
route(/^\/send\/([^/]+)\/([^/]+)$/, sendPage);
route(/^\/history$/, historyPage);
route(/^\/settings$/, settingsPage);
route(/^\/settings\/caption$/, captionTemplatePage);
route(/^\/welcome$/, onboardingPage);

setGuard((path) => {
  const s = settings();
  const ready = s.onboardingDone && s.instructorName !== null && s.recipientNumber !== null;
  if (!ready && path !== '/welcome') return '/welcome';
  return null;
});

start(document.getElementById('app')!);
requestPersistentStorage();

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register('./sw.js').catch(() => undefined);
}
