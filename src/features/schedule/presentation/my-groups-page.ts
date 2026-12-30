import { getMyGroups, getSessionNote, refreshSchedule, type MyGroupsView } from '../../../app/services.ts';
import { clockLabel } from '../../../core/utils/clock-time.ts';
import { shortDateLabel, timeLabel } from '../../../core/utils/date-labels.ts';
import { withoutPdfExtension } from '../../../core/utils/file-names.ts';
import { dayLabel, dayShortLabel, type ScheduleDay } from '../../../core/utils/schedule-day.ts';
import { appBar, iconButton, loadingView, messageView, spinner, textDialog, toast } from '../../../ui/components.ts';
import { h, icon, mount } from '../../../ui/dom.ts';
import { pullToRefresh } from '../../../ui/pull-to-refresh.ts';
import { navigate, path } from '../../../ui/router.ts';
import { groupKey, type Group } from '../domain/group.ts';
import { groupsOn, isEmptyMyGroups, type GroupOverview } from '../domain/my-groups.ts';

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

  /** `fromSheet` first gets the current sheet; if that fails, the groups stay as they are. */
  async function load(fromSheet = false) {
    if (refreshing) return;
    refreshing = true;
    if (fromSheet) {
      refreshButton.replaceChildren(spinner());
      const refreshed = await refreshSchedule();
      toast(refreshed.ok ? 'The schedule is up to date.' : refreshed.failure.message);
    }
    const result = await getMyGroups();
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

  pullToRefresh(page, body, () => load(true));
  void load();
  return page;
}

/**
 * The day picked in the day bar. Kept while the app is open (going to a
 * group and back keeps it) but only for the calendar day it was picked on,
 * so the app always opens on today.
 */
let picked: { day: ScheduleDay; on: string } | null = null;

function render({ groups, schedule }: MyGroupsView): HTMLElement {
  if (isEmptyMyGroups(groups)) {
    return messageView({
      icon: 'event',
      title: 'No groups found',
      message: 'Your regular schedule has no classes. Pick another name in Settings.',
      action: { label: 'Open settings', onClick: () => navigate('/settings') },
    });
  }
  const todayKey = new Date().toDateString();
  let selected = picked?.on === todayKey ? picked.day : groups.today;

  const dayBar = h('div', { class: 'day-bar', role: 'tablist', 'aria-label': 'Day' });
  const list = h('div', { class: 'day-view', role: 'tabpanel' });

  const show = () => {
    mount(
      dayBar,
      groups.days.map(({ day, groups: dayGroups }) =>
        h(
          'button',
          {
            type: 'button',
            role: 'tab',
            'aria-selected': String(day === selected),
            'aria-label': `${dayLabel(day)}${dayGroups.length === 0 ? ', no classes' : `, ${dayGroups.length} classes`}`,
            class: `day-chip${day === selected ? ' day-chip--selected' : ''}${day === groups.today ? ' day-chip--today' : ''}`,
            onclick: () => {
              selected = day;
              picked = { day, on: todayKey };
              show();
            },
          },
          h('span', null, dayShortLabel(day)),
          h('span', { class: `day-chip__dot${dayGroups.length === 0 ? ' day-chip__dot--empty' : ''}` }),
        ),
      ),
    );
    const dayGroups = groupsOn(groups, selected);
    mount(
      list,
      h(
        'h2',
        { class: `day-header${selected === groups.today ? ' day-header--today' : ''}` },
        selected === groups.today ? `Today · ${dayLabel(selected)}` : dayLabel(selected),
      ),
      dayGroups.length === 0
        ? h('p', { class: 'muted inset' }, selected === groups.today ? 'No classes today.' : `No classes on ${dayLabel(selected)}.`)
        : h('div', { class: 'card group-list' }, dayGroups.map(groupRow)),
    );
  };
  show();

  const updated = `${shortDateLabel(schedule.generatedAt)} ${timeLabel(schedule.generatedAt)}`;
  return h(
    'div',
    null,
    dayBar,
    list,
    schedule.offline
      ? h(
          'div',
          { class: 'banner banner--warning', role: 'status' },
          icon('cloudOff', 20),
          h('span', null, `You're offline. Showing the schedule from ${updated}.`),
        )
      : h('p', { class: 'sync-note' }, `Schedule updated ${updated}`),
  );
}

/** Opens the note written on the group's cell in the schedule sheet. */
function notesButton(group: Group): HTMLElement {
  let loading = false;
  const el = iconButton('notes', `Notes of ${group.course}, ${clockLabel(group.time)}`, () => void open());
  async function open() {
    if (loading) return;
    loading = true;
    el.replaceChildren(spinner());
    const note = await getSessionNote(group);
    loading = false;
    el.replaceChildren(icon('notes'));
    if (!el.isConnected) return; // The page or day was changed meanwhile.
    if (!note.ok) return toast(note.failure.message);
    const { text, savedAt } = note.value;
    if (text === null) return toast('This session has no notes in the schedule sheet.');
    void textDialog({
      title: `${group.course} · ${dayShortLabel(group.day)} ${clockLabel(group.time)}`,
      text,
      footnote: savedAt
        ? `Couldn't reach the sheet. Saved copy from ${shortDateLabel(savedAt)} ${timeLabel(savedAt)}.`
        : undefined,
    });
  }
  return el;
}

const groupRow = (overview: GroupOverview): HTMLElement =>
  h('div', { class: 'group-row' }, groupCard(overview), notesButton(overview.group));

function groupCard({ group, lastSent }: GroupOverview): HTMLElement {
  return h(
    'button',
    {
      type: 'button',
      class: 'group-card',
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
