import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';

import { clockLabel, clockTime } from '../../../src/core/utils/clock-time.ts';
import { dayLabel } from '../../../src/core/utils/schedule-day.ts';
import {
  firstGrid,
  parseBlocks,
  parseWorkbook,
} from '../../../src/features/schedule/data/schedule-grid-parser.ts';
import { cellText, readWorkbook } from '../../../src/features/schedule/data/xlsx-sheet-reader.ts';
import {
  describeGroupKey,
  groupKey,
  groupsFor,
  type Group,
} from '../../../src/features/schedule/domain/group.ts';

const days = ['Friday', 'Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'];

/** A small but messy two-instructor sheet mirroring the real layout. */
const sampleSheet = (): string[][] => [
  ['Instructors schedule'],
  [],
  ['Mahmoud Asal'],
  ['', ...days],
  ['10:00 AM', 'Robot Low L2', '', 'Day off', '', '', '', ''],
  ['3:00 PM', '', 'Python L1', '', 'Web OnLine L5', '', 'تعويض', ''],
  ['5:30 PM', '', '', '', '', 'Mobil App L1', 'DAY OFF', 'Robot l 6'],
  [],
  ['compensation'],
  ['', ...days],
  ['10:00 AM', 'Scratch L3', '', '', '', '', '', ''],
  [],
  // Second block, columns shifted right by two and "Thurs" spelling.
  ['', '', 'NABIL'],
  ['', '', 'Time', 'FRIDAY', 'saturday', 'Sunday', 'MONDAY', 'Tuesday', 'Wednesday', 'Thurs'],
  ['', '', '11:00 AM', '', 'Python L2', '', '', '', '', ''],
  ['', '', '1:00 PM', 'Robot L1', '', '', '', '', '', 'Web pr L3'],
  [],
  ['', '', 'compensation'],
  ['', '', '', ...days],
  ['', '', '9:00 AM', 'Python L4'],
  // Third block with Arabic letters in the name.
  ['Kareem ءء'],
  ['', ...days],
  ['6:00 PM', '', '', '', '', '', '', 'Scratch L1'],
];

const describeGroups = (groups: readonly Group[] | null) =>
  (groups ?? []).map((g) => `${dayLabel(g.day)} ${clockLabel(g.time)} ${g.course}`).sort();

describe('parseBlocks', () => {
  test('finds every instructor block', () => {
    expect([...parseBlocks(sampleSheet()).keys()]).toEqual(['Mahmoud Asal', 'NABIL', 'Kareem ءء']);
  });

  test('reads the first grid of a block as groups', () => {
    expect(describeGroups(groupsFor(parseBlocks(sampleSheet()), 'Mahmoud Asal'))).toEqual(
      [
        'Friday 10:00 AM Robot Low',
        'Saturday 3:00 PM Python',
        'Monday 3:00 PM Web',
        'Tuesday 5:30 PM Mobil App',
        'Thursday 5:30 PM Robot',
      ].sort(),
    );
  });

  test('ignores the compensation grid', () => {
    const groups = groupsFor(parseBlocks(sampleSheet()), 'Mahmoud Asal')!;
    expect(groups.some((g) => g.course === 'Scratch')).toBe(false);
  });

  test('ignores Day off and تعويض cells', () => {
    const groups = groupsFor(parseBlocks(sampleSheet()), 'Mahmoud Asal')!;
    expect(groups.some((g) => g.day === 'sunday' || g.day === 'wednesday')).toBe(false);
  });

  test('handles offset columns and a "Thurs" header', () => {
    expect(describeGroups(groupsFor(parseBlocks(sampleSheet()), 'nabil'))).toEqual(
      ['Saturday 11:00 AM Python', 'Friday 1:00 PM Robot', 'Thursday 1:00 PM Web'].sort(),
    );
  });

  test('keeps the raw cell text', () => {
    const groups = groupsFor(parseBlocks(sampleSheet()), 'Mahmoud Asal')!;
    expect(groups.find((g) => g.course === 'Web')!.rawCell).toBe('Web OnLine L5');
  });

  test('builds group keys from day, time and course', () => {
    const [group] = groupsFor(parseBlocks(sampleSheet()), 'Kareem ءء')!;
    expect(groupKey(group!)).toBe('thursday|6:00 PM|Scratch');
    expect(group!.time).toEqual(clockTime(18, 0));
  });

  test('returns no instructors for a sheet without day headers', () => {
    expect(parseBlocks([['hello', 'world'], ['10:00 AM', 'Python']]).size).toBe(0);
  });

  test('survives empty and ragged rows', () => {
    const result = parseBlocks([
      [],
      ['Solo'],
      ['', 'Friday', 'Saturday', 'Sunday', 'Monday'],
      ['10:00 AM'],
      ['11:00 AM', 'Python L1', '', '', '', '', '', '', '', ''],
    ]);
    expect(groupsFor(result, 'Solo')![0]!.course).toBe('Python');
  });
});

describe('describeGroupKey', () => {
  test('gives a readable label', () => {
    expect(describeGroupKey('friday|10:00 AM|Python')).toBe('Python · Fri 10:00 AM');
  });
});

describe('parseWorkbook', () => {
  const oneInstructorSheet = [
    ['', ...days],
    ['10:00 AM', 'Python L1'],
    ['compensation'],
    ['', ...days],
    ['11:00 AM', 'Scratch L2'],
  ];

  test('names a single-instructor worksheet after its tab and uses its first grid', () => {
    const result = parseWorkbook([{ name: ' Adham ', rows: oneInstructorSheet }]);
    expect(describeGroups(groupsFor(result, 'Adham'))).toEqual(['Friday 10:00 AM Python']);
  });

  test('firstGrid returns null without a day header', () => {
    expect(firstGrid([['nothing here']])).toBeNull();
  });

  test('throws when no worksheet has a schedule', () => {
    expect(() => parseWorkbook([{ name: 'Empty', rows: [['x']] }])).toThrow(/No schedule found/);
  });
});

describe('cellText', () => {
  test('turns Excel time fractions into clock labels', () => {
    expect(cellText(10 / 24)).toBe('10:00 AM');
  });

  test('keeps whole numbers and trims text', () => {
    expect(cellText(2026)).toBe('2026');
    expect(cellText('  Python L1 ')).toBe('Python L1');
    expect(cellText(null)).toBe('');
  });
});

// The real sheet holds personal data and is never committed; these run only
// when it is at test/fixtures/schedule.xlsx.
const fixture = resolve(import.meta.dirname, '../../fixtures/schedule.xlsx');
describe.skipIf(!existsSync(fixture))('real schedule fixture', () => {
  const load = () => parseWorkbook(readWorkbook(new Uint8Array(readFileSync(fixture))));

  test('finds Mahmoud Asal with Friday 10:00 AM Robot Low', () => {
    const groups = describeGroups(groupsFor(load(), 'Mahmoud Asal'));
    expect(groups).toContain('Friday 10:00 AM Robot Low');
    expect(groups).toContain('Friday 3:00 PM Mobil App');
    expect(groups).toHaveLength(23);
  });

  test('takes instructor names from the worksheet tabs', () => {
    const names = [...load().keys()];
    expect(names).toEqual(expect.arrayContaining(['Mahmoud Asal', 'NABIL', 'Kareem', 'Adham']));
    expect(names).not.toContain('ءء');
  });

  test('ignores the compensation grid (second grid of a sheet)', () => {
    // "Robot l3" only appears in Adham's compensation grid.
    const adham = groupsFor(load(), 'Adham')!;
    expect(adham.some((g) => g.day === 'tuesday' && g.course === 'Robot')).toBe(false);
  });
});
