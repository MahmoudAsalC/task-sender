import { getGroup, getTaskPicker, type TaskPickerData } from '../../../app/services.ts';
import { clockLabel } from '../../../core/utils/clock-time.ts';
import { shortDateLabel } from '../../../core/utils/date-labels.ts';
import { isVideoFileName } from '../../../core/utils/file-names.ts';
import { dayLabel } from '../../../core/utils/schedule-day.ts';
import { appBar, loadingView, messageView } from '../../../ui/components.ts';
import { h, icon, mount } from '../../../ui/dom.ts';
import { navigate, path } from '../../../ui/router.ts';
import { groupKey, type Group } from '../../schedule/domain/group.ts';
import { relativePath, sessionKinds, sessionTitle, type Course, type Level } from '../domain/tasks.ts';

/** Remembers the picked course/level per group while the app is open. */
const lastPick = new Map<string, { course: string; level: string | null }>();

export async function taskPickerPage([key]: readonly string[]): Promise<HTMLElement> {
  const group = await getGroup(key!);
  if (!group.ok) {
    return h(
      'div',
      { class: 'page' },
      appBar({ title: 'Pick a task', showBack: true }),
      messageView({
        icon: 'event',
        title: "Can't open this group",
        message: group.failure.message,
        error: true,
        action: { label: 'Back to my groups', onClick: () => navigate('/', { replace: true }) },
      }),
    );
  }
  const g = group.value;
  const body = h('main', { class: 'content' }, loadingView());
  const page = h(
    'div',
    { class: 'page' },
    appBar({ title: g.course, subtitle: `${dayLabel(g.day)} · ${clockLabel(g.time)}`, showBack: true }),
    body,
  );

  const data = await getTaskPicker(g);
  if (!data.ok) {
    mount(
      body,
      messageView({ icon: 'cloudOff', title: "Can't load the tasks", message: data.failure.message, error: true }),
    );
  } else if (data.value.catalog.courses.length === 0) {
    mount(body, messageView({ icon: 'pdf', title: 'No tasks published', message: 'Rebuild the site content.' }));
  } else {
    picker(body, g, data.value);
  }
  return page;
}

function picker(body: HTMLElement, group: Group, data: TaskPickerData) {
  const { courses } = data.catalog;
  const remembered = lastPick.get(groupKey(group));
  let course: Course | null =
    courses.find((c) => c.name === remembered?.course) ??
    (data.suggestedCourse === null ? null : courses[data.suggestedCourse]!);
  let level: Level | null =
    course?.levels.find((l) => l.name === remembered?.level) ??
    (course?.levels.length === 1 ? course.levels[0]! : null);

  const render = () => {
    if (course !== null) lastPick.set(groupKey(group), { course: course.name, level: level?.name ?? null });
    mount(
      body,
      chips('Course', courses, course, (c) => {
        course = c;
        level = c.levels.length === 1 ? c.levels[0]! : null;
        render();
      }),
      course !== null &&
        (course.levels.length === 0
          ? h('p', { class: 'muted inset' }, 'No level folders in this course.')
          : chips('Level', course.levels, level, (l) => {
              level = l;
              render();
            })),
      course !== null && level !== null && sessions(group, course, level, data.sent),
    );
  };
  render();
}

function chips<T extends { name: string }>(
  label: string,
  items: readonly T[],
  selected: T | null,
  onSelect: (item: T) => void,
): HTMLElement {
  return h(
    'section',
    { class: 'chip-section' },
    h('h2', { class: 'section-label' }, label),
    h(
      'div',
      { class: 'chips', role: 'radiogroup', 'aria-label': label },
      items.map((item) =>
        h(
          'button',
          {
            type: 'button',
            role: 'radio',
            'aria-checked': String(item === selected),
            class: `chip${item === selected ? ' chip--selected' : ''}`,
            onclick: () => onSelect(item),
          },
          item === selected && icon('check', 18),
          item.name,
        ),
      ),
    ),
  );
}

function sessions(group: Group, course: Course, level: Level, sent: ReadonlyMap<string, Date>): HTMLElement {
  return h(
    'section',
    null,
    h('h2', { class: 'section-label' }, 'Session'),
    level.sessions.length === 0
      ? h('p', { class: 'muted inset' }, 'No PDF files in this level.')
      : h(
          'ul',
          { class: 'list' },
          level.sessions.map((session) => {
            const task = { course: course.name, level: level.name, session };
            const sentAt = sent.get(relativePath(task));
            const kinds = sessionKinds(session);
            return h(
              'li',
              null,
              h(
                'button',
                {
                  type: 'button',
                  class: 'list-item',
                  onclick: () => navigate(path('send', groupKey(group), relativePath(task))),
                },
                icon('pdf'),
                h(
                  'span',
                  { class: 'list-item__text' },
                  h('span', null, kinds === null ? session.name : sessionTitle(session)),
                  kinds !== null && h('span', { class: 'list-item__sub' }, kinds),
                  session.attachments.some((a) => isVideoFileName(a.name)) &&
                    h('span', { class: 'list-item__sub' }, icon('video', 16), '+ video'),
                ),
                sentAt === undefined
                  ? icon('chevron', 20)
                  : h('span', { class: 'badge' }, `Sent ✓ ${shortDateLabel(sentAt)}`),
              ),
            );
          }),
        ),
  );
}
