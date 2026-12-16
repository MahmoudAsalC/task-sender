import {
  deleteHistoryEntry,
  getHistory,
  historyCsvFile,
  restoreHistoryEntry,
  sharing,
} from '../../../app/services.ts';
import { longDate, timeLabel } from '../../../core/utils/date-labels.ts';
import { appBar, iconButton, messageView, toast } from '../../../ui/components.ts';
import { h, icon, mount } from '../../../ui/dom.ts';
import { describeGroupKey } from '../../schedule/domain/group.ts';
import { matchesFilter, noFilter, type HistoryEntry, type HistoryFilter } from '../domain/history.ts';

export function historyPage(): HTMLElement {
  const body = h('main', { class: 'content' });
  let filter: HistoryFilter = noFilter;

  async function exportCsv() {
    const file = historyCsvFile();
    if (!file.ok) return toast(file.failure.message);
    if (sharing.canShare(file.value)) {
      const shared = await sharing.share(file.value, '');
      if (!shared.ok) toast(shared.failure.message);
    } else {
      sharing.download(file.value);
    }
  }

  function remove(entry: HistoryEntry) {
    const result = deleteHistoryEntry(entry.id);
    if (!result.ok) return toast(result.failure.message);
    render();
    toast(`Deleted ${entry.sessionFile}`, {
      label: 'Undo',
      onClick: () => {
        const restored = restoreHistoryEntry(entry);
        if (!restored.ok) toast(restored.failure.message);
        render();
      },
    });
  }

  function render() {
    const all = getHistory();
    if (!all.ok) {
      mount(body, messageView({ icon: 'history', title: "Can't load history", message: all.failure.message, error: true }));
      return;
    }
    const groupKeys = [...new Set(all.value.map((e) => e.groupKey))].sort();
    const courses = [...new Set(all.value.map((e) => e.course))].sort();
    const entries = all.value.filter((e) => matchesFilter(filter, e));

    mount(
      body,
      groupKeys.length > 0 &&
        h(
          'div',
          { class: 'filters' },
          select('Group', 'All groups', groupKeys, describeGroupKey, filter.groupKey, (v) => {
            filter = { ...filter, groupKey: v };
            render();
          }),
          select('Course', 'All courses', courses, (c) => c, filter.course, (v) => {
            filter = { ...filter, course: v };
            render();
          }),
        ),
      entries.length === 0
        ? messageView({ icon: 'history', title: all.value.length === 0 ? 'Nothing sent yet' : 'No entries for this filter' })
        : h(
            'ul',
            { class: 'list' },
            entries.map((e) =>
              h(
                'li',
                { class: 'list-item list-item--static' },
                icon('pdf'),
                h(
                  'span',
                  { class: 'list-item__text' },
                  h('span', null, e.sessionFile),
                  h('span', { class: 'list-item__sub' }, `${describeGroupKey(e.groupKey)} · ${e.level}`),
                  h('span', { class: 'list-item__sub' }, `${longDate(e.sentAt)} · ${timeLabel(e.sentAt)}`),
                ),
                h('button', { type: 'button', class: 'text-button text-button--danger', onclick: () => remove(e) }, 'Delete'),
              ),
            ),
          ),
    );
  }

  render();
  return h(
    'div',
    { class: 'page' },
    appBar({ title: 'History', showBack: true, actions: [iconButton('share', 'Export CSV', () => void exportCsv())] }),
    body,
  );
}

function select(
  label: string,
  allLabel: string,
  values: readonly string[],
  describe: (v: string) => string,
  selected: string | null,
  onChange: (v: string | null) => void,
): HTMLElement {
  const el = h(
    'select',
    { class: 'field__input', 'aria-label': label, onchange: () => onChange(el.value === '' ? null : el.value) },
    h('option', { value: '' }, allLabel),
    values.map((v) => h('option', { value: v, selected: v === selected }, describe(v))),
  );
  return h('label', { class: 'field field--compact' }, h('span', { class: 'field__label' }, label), el);
}
