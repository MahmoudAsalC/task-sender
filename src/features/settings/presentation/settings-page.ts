import { canPromptInstall, isInstalled, manualInstallHint, promptInstall } from '../../../app/install.ts';
import {
  content,
  getInstructors,
  getSchedule,
  offlineCache,
  recipientNumberError,
  setRecipientNumber,
  settings,
  updateSettings,
} from '../../../app/services.ts';
import { shortDateLabel, timeLabel } from '../../../core/utils/date-labels.ts';
import { formatSize } from '../../../core/utils/format-size.ts';
import { appBar, choiceDialog, inputDialog, toast } from '../../../ui/components.ts';
import { applyTheme } from '../../../ui/theme.ts';
import { h, icon, mount, type IconName } from '../../../ui/dom.ts';
import { navigate } from '../../../ui/router.ts';
import type { ThemePreference } from '../domain/settings.ts';

export function settingsPage(): HTMLElement {
  const body = h('main', { class: 'content' });
  let saving: string | null = null;

  async function render() {
    const s = settings();
    const [instructors, tasks, schedule] = await Promise.all([
      getInstructors(),
      content.loadTasks(),
      getSchedule(),
    ]);
    mount(
      body,
      h('h2', { class: 'section-label' }, 'Sending'),
      row('phone', 'Recipient number', s.recipientNumber ? `+${s.recipientNumber}` : 'Not set', async () => {
        const input = await inputDialog({
          title: 'Recipient number',
          label: 'WhatsApp number',
          hint: 'The class group admin who forwards the tasks. International format, e.g. 201012345678.',
          initial: s.recipientNumber ?? '',
          inputMode: 'tel',
          validate: recipientNumberError,
        });
        if (input === null) return;
        const saved = setRecipientNumber(input);
        if (!saved.ok) toast(saved.failure.message);
        void render();
      }),
      row('send', 'Caption template', s.captionTemplate.replaceAll('\n', ' · '), () => navigate('/settings/caption')),
      row(
        'event',
        'Instructor',
        s.instructorName ?? 'Not chosen',
        instructors.ok && instructors.value.length > 0
          ? async () => {
              const picked = await choiceDialog({
                title: 'Who are you?',
                choices: instructors.value,
                selected: s.instructorName,
              });
              if (picked === null) return;
              const saved = updateSettings({ instructorName: picked });
              if (!saved.ok) toast(saved.failure.message);
              void render();
            }
          : null,
      ),

      h('h2', { class: 'section-label' }, 'Content'),
      h(
        'p',
        { class: 'muted small inset' },
        'Tasks and the schedule update every morning. Pull down on My Groups to get the latest schedule now.',
      ),
      row(
        'event',
        'Schedule',
        schedule.ok
          ? `${schedule.value.instructors.length} instructors · updated ${stamp(schedule.value.generatedAt)}`
          : schedule.failure.message,
        null,
      ),
      row(
        'pdf',
        'Tasks',
        tasks.ok
          ? `${tasks.value.data.name} · ${tasks.value.data.courses.length} courses · updated ${stamp(tasks.value.generatedAt)}`
          : tasks.failure.message,
        null,
      ),
      tasks.ok &&
        row(
          'download',
          'Save all PDFs for offline use',
          saving ?? `${formatSize(offlineCache.pdfBytes(tasks.value.data))} · videos are saved once sent`,
          saving !== null
            ? null
            : async () => {
                saving = 'Starting…';
                void render();
                const failed = await offlineCache.savePdfs(tasks.value.data, (done, total) => {
                  saving = `Saving ${done} of ${total}…`;
                  const sub = body.querySelector('[data-row="Save all PDFs for offline use"] .list-item__sub');
                  if (sub) sub.textContent = saving;
                });
                saving = null;
                toast(failed === 0 ? 'All PDFs are saved on this device.' : `${failed} files could not be saved. Try again online.`);
                void render();
              },
        ),

      h('h2', { class: 'section-label' }, 'App'),
      !isInstalled() &&
        row('install', 'Install on this phone', canPromptInstall() ? 'Adds Task Sender to your home screen' : manualInstallHint(), canPromptInstall()
          ? async () => {
              await promptInstall();
              void render();
            }
          : null),
      h('div', { class: 'inset' }, themePicker(s.theme, (theme) => {
        const saved = updateSettings({ theme });
        if (!saved.ok) toast(saved.failure.message);
        applyTheme(theme);
        void render();
      })),
    );
  }

  void render();
  return h('div', { class: 'page' }, appBar({ title: 'Settings', showBack: true }), body);
}

const stamp = (d: Date) => `${shortDateLabel(d)} ${timeLabel(d)}`;

function row(iconName: IconName, title: string, subtitle: string, onClick: (() => void) | null): HTMLElement {
  const inner = [
    icon(iconName),
    h('span', { class: 'list-item__text' }, h('span', null, title), h('span', { class: 'list-item__sub' }, subtitle)),
    onClick && icon('chevron', 20),
  ];
  return onClick === null
    ? h('div', { class: 'list-item list-item--static', 'data-row': title }, inner)
    : h('button', { type: 'button', class: 'list-item', 'data-row': title, onclick: onClick }, inner);
}

function themePicker(selected: ThemePreference, onSelect: (t: ThemePreference) => void): HTMLElement {
  const options: [ThemePreference, string][] = [
    ['system', 'System'],
    ['light', 'Light'],
    ['dark', 'Dark'],
  ];
  return h(
    'div',
    { class: 'segmented', role: 'radiogroup', 'aria-label': 'Theme' },
    options.map(([value, label]) =>
      h(
        'button',
        {
          type: 'button',
          role: 'radio',
          'aria-checked': String(value === selected),
          class: `segmented__option${value === selected ? ' segmented__option--selected' : ''}`,
          onclick: () => onSelect(value),
        },
        label,
      ),
    ),
  );
}
