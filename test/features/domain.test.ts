import { describe, expect, test } from 'vitest';

import { clockTime } from '../../src/core/utils/clock-time.ts';
import {
  buildHistoryCsv,
  latestPerGroup,
  matchesFilter,
  sentFilesForGroup,
  type HistoryEntry,
} from '../../src/features/history/domain/history.ts';
import type { Group, ParsedSchedule } from '../../src/features/schedule/domain/group.ts';
import {
  buildMyGroups,
  findGroup,
  groupsOn,
  isEmptyMyGroups,
} from '../../src/features/schedule/domain/my-groups.ts';
import {
  captionValues,
  defaultCaptionTemplate,
  renderCaption,
  sampleCaptionValues,
} from '../../src/features/sending/domain/caption.ts';
import {
  normalizeRecipientNumber,
  validateRecipientNumber,
} from '../../src/features/settings/domain/settings.ts';
import { bestFolderMatch } from '../../src/features/tasks/domain/folder-matcher.ts';
import {
  findTask,
  joinSessionFiles,
  relativePath,
  sentName,
  sessionName,
  type Session,
  type TaskCatalog,
  type TaskFile,
} from '../../src/features/tasks/domain/tasks.ts';

const python: Group = { day: 'friday', time: clockTime(10, 0), course: 'Python', rawCell: 'Python L1' };
const task: TaskFile = {
  course: 'Python',
  level: 'L3',
  session: { name: 'Session 3.pdf', url: 'x', size: 1, attachments: [] },
};
// Tuesday 1 Dec 2026 → the nearest Friday is 4 Dec.
const tuesday = new Date(2026, 11, 1, 9);

const entry = (id: number, groupKey: string, path: string, sentAt: Date): HistoryEntry => ({
  id,
  groupKey,
  course: 'Python',
  level: 'L1',
  sessionFile: path.split('/').pop()!,
  relativePath: path,
  caption: 'c',
  sentAt,
});

describe('caption', () => {
  test('renders the default template', () => {
    expect(renderCaption(defaultCaptionTemplate, captionValues(python, task, tuesday))).toBe(
      '📘 Python\n🗓 Friday – 10:00 AM\nTask: Session 3',
    );
  });

  test('fills every placeholder', () => {
    expect(
      renderCaption('{course}|{day}|{time}|{date}|{level}|{session}', captionValues(python, task, tuesday)),
    ).toBe('Python|Friday|10:00 AM|Fri 4 Dec 2026|L3|Session 3');
  });

  test('a make-up class takes the course from the task', () => {
    const makeup: Group = { day: 'wednesday', time: clockTime(17, 0), course: 'تعويض', rawCell: 'تعويض' };
    expect(renderCaption('{course}', captionValues(makeup, task, tuesday))).toBe('Python – تعويض');
  });

  test('accepts {sessionFileName} as an alias', () => {
    expect(renderCaption('Task: {sessionFileName}', sampleCaptionValues)).toBe('Task: Session 3');
  });

  test('leaves unknown placeholders untouched', () => {
    expect(renderCaption('{course} {unknown}', sampleCaptionValues)).toBe('Python {unknown}');
  });

  test('{date} uses the previous occurrence when it is closer', () => {
    const sunday: Group = { day: 'sunday', time: clockTime(15, 0), course: 'Web', rawCell: 'Web' };
    expect(renderCaption('{date}', captionValues(sunday, task, tuesday))).toBe('Sun 29 Nov 2026');
  });
});

describe('recipient number', () => {
  test('normalizes spaces, dashes and a leading plus', () => {
    expect(normalizeRecipientNumber('+20 10-1234 5678')).toBe('201012345678');
  });

  test('normalizes a leading 00', () => {
    expect(normalizeRecipientNumber('00201012345678')).toBe('201012345678');
  });

  test('accepts a valid international number', () => {
    expect(validateRecipientNumber('201012345678')).toBeNull();
  });

  test.each(['', '01012345678', '20abc', '201234', '2012345678901234'])('rejects %j', (n) => {
    expect(validateRecipientNumber(n)).not.toBeNull();
  });
});

describe('bestFolderMatch', () => {
  const folders = ['Mobile App', 'Python', 'Robotics', 'Scratch', 'Web Development'];

  test.each([
    ['python', 1],
    ['Mobil App', 0],
    ['Web', 4],
    ['Robot', 2],
    ['Scratch L3', 3],
  ])('%s → index %i', (course, index) => {
    expect(bestFolderMatch(course, folders)).toBe(index);
  });

  test('returns null when nothing is similar', () => {
    expect(bestFolderMatch('Chemistry', folders)).toBeNull();
  });

  test('returns null for empty input or no folders', () => {
    expect(bestFolderMatch('', folders)).toBeNull();
    expect(bestFolderMatch('Python', [])).toBeNull();
  });

  const real = ['AI', 'C++', 'ESS - Spike Essential', 'Lego', 'Mobile App', 'Python', 'Robot', 'Scratch', 'Spike Prime', 'Web', 'Wedo'];
  test.each([
    ['Robot Low', 'Robot'],
    ['Mobil App', 'Mobile App'],
    ['MOBIL APP', 'Mobile App'],
    ['python', 'Python'],
    ['SCRATCH', 'Scratch'],
    ['web', 'Web'],
    ['wedo', 'Wedo'],
    ['Lego', 'Lego'],
    ['ESS', 'ESS - Spike Essential'],
    ['AI', 'AI'],
    ['Ai', 'AI'],
  ])('real folders: %s → %s', (course, folder) => {
    const i = bestFolderMatch(course, real);
    expect(i === null ? null : real[i]).toBe(folder);
  });

  // tool/build_tasks_folder.py saves "Robotics" as "Robot" for this.
  test.each([
    ['Robot', 'Robot'],
    ['ROBOT', 'Robot'],
    ['robot low', 'Robot Low'],
  ])('Robot and Robot Low stay apart: %s → %s', (course, folder) => {
    const folders = ['Robot', 'Robot Low'];
    expect(folders[bestFolderMatch(course, folders)!]).toBe(folder);
  });

  test('courses without content are not force-matched', () => {
    expect(bestFolderMatch('icdl', real)).toBeNull();
    expect(bestFolderMatch('Cyber', real)).toBeNull();
  });
});

describe('findTask', () => {
  const catalog: TaskCatalog = {
    name: 'Tasks',
    generatedAt: new Date(0),
    courses: [{ name: 'Python', levels: [{ name: 'L3', sessions: [task.session] }] }],
  };

  test('finds a session by its relative path', () => {
    expect(findTask(catalog, 'Python/L3/Session 3.pdf')?.session.name).toBe('Session 3.pdf');
  });

  test('returns null for an unknown path', () => {
    expect(findTask(catalog, 'Python/L3/Session 9.pdf')).toBeNull();
  });
});

describe('joinSessionFiles', () => {
  const file = (name: string, attachments: Session['attachments'] = []): Session => ({ name, url: name, size: 1, attachments });
  const video = { name: 'Session 1 - Task.mp4', url: 'v', size: 1 };
  const inLevel = (session: Session): TaskFile => ({ course: 'Python', level: 'L1', session });

  test('joins the task, the summary and the video of a session, in that order', () => {
    const joined = joinSessionFiles([file('Session 1 - Summary.pdf'), file('Session 1 - Task.pdf', [video])]);
    expect(joined.map((s) => [s.name, ...s.attachments.map((a) => a.name)])).toEqual([
      ['Session 1 - Task.pdf', 'Session 1 - Summary.pdf', 'Session 1 - Task.mp4'],
    ]);
  });

  test('joins a homework with its summary', () => {
    const [joined] = joinSessionFiles([file('Session 2 - Summary.pdf'), file('Session 2 - Homework.pdf')]);
    expect(sentName(joined!)).toBe('Session 2 - Homework + Summary');
  });

  test('keeps different sessions and plain names apart', () => {
    const names = ['Session 1 - Task.pdf', 'Session 10 - Summary.pdf', 'Task 1.pdf'];
    expect(joinSessionFiles(names.map((n) => file(n))).map((s) => s.name)).toEqual(names);
  });

  test('a joined session is called "Session 1" in the caption', () => {
    const [joined] = joinSessionFiles([file('Session 1 - Task.pdf'), file('Session 1 - Summary.pdf')]);
    expect(sessionName(inLevel(joined!))).toBe('Session 1');
  });

  test('a session with one PDF keeps its full name', () => {
    const [single] = joinSessionFiles([file('Session 1 - Summary.pdf')]);
    expect(sessionName(inLevel(single!))).toBe('Session 1 - Summary');
  });

  test('a joined session still matches history saved for its task', () => {
    const [joined] = joinSessionFiles([file('Session 1 - Summary.pdf'), file('Session 1 - Task.pdf')]);
    expect(relativePath(inLevel(joined!))).toBe('Python/L1/Session 1 - Task.pdf');
  });

  test('history of the summary alone does not mark the unsent task as sent', () => {
    const [joined] = joinSessionFiles([file('Session 1 - Summary.pdf'), file('Session 1 - Task.pdf')]);
    const sent = sentFilesForGroup([entry(1, 'g', 'Python/L1/Session 1 - Summary.pdf', tuesday)], 'g');
    expect(sent.has(relativePath(inLevel(joined!)))).toBe(false);
  });
});

describe('history', () => {
  const a = 'friday|10:00 AM|Python';
  const b = 'monday|3:00 PM|Web';
  const entries = [
    entry(1, a, 'Python/L1/S1.pdf', new Date(2026, 11, 1)),
    entry(2, a, 'Python/L1/S2.pdf', new Date(2026, 11, 8)),
    entry(3, b, 'Web/L1/S1.pdf', new Date(2026, 11, 2)),
    entry(4, a, 'Python/L1/S1.pdf', new Date(2026, 11, 9)),
  ];

  test('latestPerGroup keeps the newest entry of each group', () => {
    const latest = latestPerGroup(entries);
    expect(latest.get(a)?.id).toBe(4);
    expect(latest.get(b)?.id).toBe(3);
  });

  test('sentFilesForGroup keeps the newest date per file of one group', () => {
    const sent = sentFilesForGroup(entries, a);
    expect([...sent.keys()].sort()).toEqual(['Python/L1/S1.pdf', 'Python/L1/S2.pdf']);
    expect(sent.get('Python/L1/S1.pdf')).toEqual(new Date(2026, 11, 9));
  });

  test('filters by group and course', () => {
    expect(entries.filter((e) => matchesFilter({ groupKey: b, course: null }, e)).map((e) => e.id)).toEqual([3]);
    expect(entries.filter((e) => matchesFilter({ groupKey: null, course: 'Web' }, e))).toEqual([]);
  });

  test('CSV has a BOM, CRLF rows and quoted fields', () => {
    const csv = buildHistoryCsv([{ ...entries[0]!, caption: 'Line 1\n"quoted"' }]);
    expect(csv.startsWith('﻿id,group,')).toBe(true);
    expect(csv).toContain('"Line 1\n""quoted"""');
    expect(csv.endsWith('\r\n')).toBe(true);
  });

  test('CSV neutralises formula injection', () => {
    const csv = buildHistoryCsv([{ ...entries[0]!, caption: '=HYPERLINK("x")' }]);
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`);
  });
});

describe('buildMyGroups', () => {
  const web: Group = { day: 'monday', time: clockTime(15, 0), course: 'Web', rawCell: 'Web' };
  const early: Group = { day: 'friday', time: clockTime(9, 0), course: 'Scratch', rawCell: 'Scratch' };
  const schedule: ParsedSchedule = new Map([['Mahmoud Asal', [python, web, early]]]);
  const friday = new Date(2026, 11, 4, 8);

  const build = (history: HistoryEntry[] = [], now = friday) => {
    const result = buildMyGroups(schedule, 'mahmoud  asal', history, now);
    if (!result.ok) throw new Error(result.failure.message);
    return result.value;
  };

  test('knows which day is today', () => {
    expect(build().today).toBe('friday');
    expect(build([], new Date(2026, 11, 2)).today).toBe('wednesday');
  });

  test('lists all seven days in Fri → Thu order for the day picker', () => {
    expect(build().days.map((d) => d.day)).toEqual([
      'friday', 'saturday', 'sunday', 'monday', 'tuesday', 'wednesday', 'thursday',
    ]);
  });

  test('sorts each day by time', () => {
    expect(groupsOn(build(), 'friday').map((g) => g.group.course)).toEqual(['Scratch', 'Python']);
  });

  test('gives days without classes an empty list', () => {
    expect(groupsOn(build(), 'sunday')).toEqual([]);
    expect(groupsOn(build(), 'monday').map((g) => g.group.course)).toEqual(['Web']);
  });

  test('attaches the last sent task', () => {
    const sent = entry(1, 'friday|10:00 AM|Python', 'Python/L1/S1.pdf', new Date(2026, 11, 1));
    expect(groupsOn(build([sent]), 'friday')[1]!.lastSent?.id).toBe(1);
  });

  test('is empty only when no day has classes', () => {
    expect(isEmptyMyGroups(build())).toBe(false);
    const none = buildMyGroups(new Map([['X', []]]), 'X', [], friday);
    expect(none.ok && isEmptyMyGroups(none.value)).toBe(true);
  });

  test('asks for a name when none is set', () => {
    const result = buildMyGroups(schedule, null, [], friday);
    expect(!result.ok && result.failure.kind).toBe('validation');
  });

  test('reports a name that is not in the schedule', () => {
    const result = buildMyGroups(schedule, 'Someone', [], friday);
    expect(!result.ok && result.failure.message).toContain('"Someone"');
  });

  test('findGroup looks a group up by key', () => {
    expect(findGroup(schedule, 'Mahmoud Asal', 'monday|3:00 PM|Web')).toBe(web);
    expect(findGroup(schedule, 'Mahmoud Asal', 'monday|4:00 PM|Web')).toBeNull();
  });
});
