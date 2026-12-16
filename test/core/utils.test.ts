import { describe, expect, test } from 'vitest';

import {
  clockLabel,
  clockTime,
  clockTimeFromDayFraction,
  parseClockTime,
} from '../../src/core/utils/clock-time.ts';
import { cleanCourseName } from '../../src/core/utils/course-name.ts';
import { shortDateLabel } from '../../src/core/utils/date-labels.ts';
import {
  fileStem,
  isPdfFileName,
  isVideoFileName,
  mimeTypeForFileName,
} from '../../src/core/utils/file-names.ts';
import { formatSize } from '../../src/core/utils/format-size.ts';
import { naturalCompare } from '../../src/core/utils/natural-sort.ts';
import { dayFromDate, nearestOccurrence, parseScheduleDay } from '../../src/core/utils/schedule-day.ts';

describe('naturalCompare', () => {
  test('sorts embedded numbers numerically', () => {
    expect(['Session 10.pdf', 'Session 2.pdf', 'Session 1.pdf'].sort(naturalCompare)).toEqual([
      'Session 1.pdf',
      'Session 2.pdf',
      'Session 10.pdf',
    ]);
  });

  test('is case-insensitive', () => {
    expect(['b', 'A', 'c'].sort(naturalCompare)).toEqual(['A', 'b', 'c']);
  });

  test('orders level folders L2 before L10', () => {
    expect(['L10', 'L2', 'L1'].sort(naturalCompare)).toEqual(['L1', 'L2', 'L10']);
  });
});

describe('cleanCourseName', () => {
  test.each([
    ['Python L1', 'Python'],
    ['Robot l 6', 'Robot'],
    ['Web OnLine L5', 'Web'],
    ['Scratch PR L2', 'Scratch'],
    ['Python private', 'Python'],
    ['Mobil App L1', 'Mobil App'],
    ['Robot Low L2', 'Robot Low'],
    ['webl5', 'web'],
    ['WEBL2', 'WEB'],
    ['WEbl1', 'WEb'],
    ['python pravite l1', 'python'],
    ['Html5', 'Html5'],
    ['Online', 'Online'],
  ])('%s → %s', (raw, expected) => {
    expect(cleanCourseName(raw)).toBe(expected);
  });
});

describe('parseClockTime', () => {
  test.each([
    ['10:00 AM', 10, 0],
    ['5:30 PM', 17, 30],
    ['5:30PM', 17, 30],
    ['12:15 am', 0, 15],
    ['12:00 PM', 12, 0],
    ['10 am', 10, 0],
    ['17:30', 17, 30],
    ['10:00:00', 10, 0],
    ['10:00 - 12:00', 10, 0],
  ])('parses %s', (raw, hour, minute) => {
    expect(parseClockTime(raw)).toEqual(clockTime(hour, minute));
  });

  test.each(['Python L1', '10', '25:00', ''])('rejects %j', (raw) => {
    expect(parseClockTime(raw)).toBeNull();
  });

  test('formats labels', () => {
    expect(clockLabel(clockTime(17, 5))).toBe('5:05 PM');
    expect(clockLabel(clockTime(0, 0))).toBe('12:00 AM');
  });

  test('converts Excel day fractions', () => {
    expect(clockTimeFromDayFraction(0.5)).toEqual(clockTime(12, 0));
    expect(clockTimeFromDayFraction(10 / 24)).toEqual(clockTime(10, 0));
    expect(clockTimeFromDayFraction(1.5)).toBeNull();
  });
});

describe('ScheduleDay', () => {
  test('parses loose spellings', () => {
    expect(parseScheduleDay('FRIDAY')).toBe('friday');
    expect(parseScheduleDay('Thurs')).toBe('thursday');
    expect(parseScheduleDay(' sat. ')).toBe('saturday');
    expect(parseScheduleDay('الجمعة')).toBe('friday');
    expect(parseScheduleDay('Time')).toBeNull();
    expect(parseScheduleDay('Su')).toBeNull();
  });

  test('maps a date to its weekday', () => {
    expect(dayFromDate(new Date(2026, 11, 4))).toBe('friday');
  });

  test('nearestOccurrence returns today on the same weekday', () => {
    const friday = new Date(2026, 11, 4, 15);
    expect(nearestOccurrence('friday', friday)).toEqual(new Date(2026, 11, 4));
  });

  test('nearestOccurrence picks the upcoming day when closer', () => {
    expect(nearestOccurrence('wednesday', new Date(2026, 11, 1))).toEqual(new Date(2026, 11, 2));
  });

  test('nearestOccurrence picks the previous day when closer', () => {
    expect(nearestOccurrence('monday', new Date(2026, 11, 1))).toEqual(new Date(2026, 10, 30));
  });
});

describe('file names', () => {
  test('fileStem drops only the last extension', () => {
    expect(fileStem('Task 1.mp4')).toBe('Task 1');
    expect(fileStem('Session 1 - Task.pdf')).toBe('Session 1 - Task');
    expect(fileStem('No extension')).toBe('No extension');
  });

  test('recognises PDFs and videos in any case', () => {
    expect(isPdfFileName('Task 1.PDF')).toBe(true);
    expect(isVideoFileName('task 2.MP4')).toBe(true);
    expect(isVideoFileName('clip.mov')).toBe(true);
    expect(isVideoFileName('Task 1.pdf')).toBe(false);
    expect(isPdfFileName('maze.sprite3.zip')).toBe(false);
  });

  test('maps file names to MIME types', () => {
    expect(mimeTypeForFileName('a.pdf')).toBe('application/pdf');
    expect(mimeTypeForFileName('a.mp4')).toBe('video/mp4');
    expect(mimeTypeForFileName('a.mov')).toBe('video/quicktime');
    expect(mimeTypeForFileName('a.bin')).toBe('application/octet-stream');
  });
});

describe('labels', () => {
  const now = new Date(2026, 11, 16, 12);

  test('shortDateLabel says Today and Yesterday', () => {
    expect(shortDateLabel(new Date(2026, 11, 16, 8), now)).toBe('Today');
    expect(shortDateLabel(new Date(2026, 11, 15, 23), now)).toBe('Yesterday');
  });

  test('shortDateLabel shows weekday this year and the year otherwise', () => {
    expect(shortDateLabel(new Date(2026, 10, 30), now)).toBe('Mon 30 Nov');
    expect(shortDateLabel(new Date(2025, 10, 30), now)).toBe('30 Nov 2025');
  });

  test('formatSize', () => {
    expect(formatSize(300 * 1024)).toBe('300 KB');
    expect(formatSize(4.25 * 1024 * 1024)).toBe('4.3 MB');
  });
});
