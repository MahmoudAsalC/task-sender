import { getMyGroups, type MyGroupsView } from '../../../app/services.ts';
import { clockLabel } from '../../../core/utils/clock-time.ts';
import { shortDateLabel, timeLabel } from '../../../core/utils/date-labels.ts';
import { withoutPdfExtension } from '../../../core/utils/file-names.ts';
import { dayLabel } from '../../../core/utils/schedule-day.ts';
import { appBar, iconButton, loadingView, messageView, spinner } from '../../../ui/components.ts';
import { h, icon, mount } from '../../../ui/dom.ts';
import { navigate, path } from '../../../ui/router.ts';
import { groupKey } from '../domain/group.ts';
import { isEmptyMyGroups, type GroupOverview } from '../domain/my-groups.ts';

export function myGroupsPage(): HTMLElement {
  const body = h('main', { class: 'content' }, loadingView());
  let refreshing = false;
  const refreshButton = iconButton('refresh', 'Check for schedule updates', () => void load(true));

  const page = h(
    'div',
    { class: 'page' },
    appBar({
      title: 'My Groups',
      actions: [
        refreshButton,
        iconButton('history', 'History', () => navigate('/history')),
        iconButton('settings', 'Settings', () => navigate('/settings')),
      ],
    }),
    body,
  );

  async function load(force = false) {
    if (refreshing) return;
    refreshing = true;
    refreshButton.replaceChildren(force ? spinner() : icon('refresh'));
    const result = await getMyGroups(force);
    refreshing = false;
    refreshButton.replaceChildren(icon('refresh'));
    if (!result.ok) {
      const needsSettings = result.failure.kind === 'validation';
      mount(
        body,
        messageView({
          icon: needsSettings ? 'settings' : 'cloudOff',
          title: "Can't show your groups",
          message: result.failure.message,
          error: true,
          action: needsSettings
            ? { label: 'Open settings', onClick: () => navigate('/settings') }
            : { label: 'Retry', onClick: () => void load(true) },
        }),
      );
      return;
    }
    mount(body, render(result.value));
  }

  void load();
  return page;
}

function render({ groups, schedule }: MyGroupsView): HTMLElement {
  if (isEmptyMyGroups(groups)) {
    return messageView({
      icon: 'event',
      title: 'No groups found',
      message: 'Your regular schedule has no classes. Pick another name in Settings.',
      action: { label: 'Open settings', onClick: () => navigate('/settings') },
    });
  }
  const updated = `${shortDateLabel(schedule.generatedAt)} ${timeLabel(schedule.generatedAt)}`;
  return h(
    'div',
    null,
    schedule.offline
      ? h(
          'div',
          { class: 'banner banner--warning', role: 'status' },
          icon('cloudOff', 20),
          h('span', null, `You're offline. Showing the schedule from ${updated}.`),
        )
      : h('p', { class: 'sync-note' }, `Schedule updated ${updated}`),
    h('h2', { class: 'day-header day-header--today' }, `Today · ${dayLabel(groups.today)}`),
    groups.todayGroups.length === 0 && h('p', { class: 'muted inset' }, 'No classes today.'),
    groups.todayGroups.map((g) => groupCard(g, true)),
    groups.otherDays.map(({ day, groups: list }) => [
      h('h2', { class: 'day-header' }, dayLabel(day)),
      list.map((g) => groupCard(g, false)),
    ]),
  );
}

function groupCard({ group, lastSent }: GroupOverview, today: boolean): HTMLElement {
  return h(
    'button',
    {
      type: 'button',
      class: `card group-card${today ? ' group-card--today' : ''}`,
      onclick: () => navigate(path('group', groupKey(group))),
    },
    h('span', { class: 'group-card__time' }, clockLabel(group.time)),
    h(
      'span',
      { class: 'group-card__body' },
      h('span', { class: 'group-card__course' }, group.course),
      h(
        'span',
        { class: 'group-card__last' },
        lastSent === null
          ? 'Nothing sent yet'
          : `Last: ${withoutPdfExtension(lastSent.sessionFile)} · ${shortDateLabel(lastSent.sentAt)}`,
      ),
    ),
    icon('chevron', 20),
  );
}
