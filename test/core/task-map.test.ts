import { describe, expect, test } from 'vitest';

import { parseTaskMap } from '../../src/core/content/task-map.ts';

describe('parseTaskMap', () => {
  test('reads new_path from a MAP.csv with a BOM and CRLF line endings', () => {
    const csv =
      '﻿new_path,original_path\r\n' +
      'AI/L1 - Python Basics/Session 1 - Task.pdf,AI/L1 - Python Basics/Session 1 - Task.pdf\r\n' +
      'Cyber Security/L1/Session 2 - Summary.pdf,CyberSecurity/L1/Session 2 - Slides.pdf\r\n';
    expect([...parseTaskMap(csv)]).toEqual([
      'AI/L1 - Python Basics/Session 1 - Task.pdf',
      'Cyber Security/L1/Session 2 - Summary.pdf',
    ]);
  });

  test('handles quoted names with commas and quotes', () => {
    const csv = 'new_path,original_path\n"Web/L1 - HTML, CSS/Session 1 - ""Intro"".pdf",x.pdf\n';
    expect([...parseTaskMap(csv)]).toEqual(['Web/L1 - HTML, CSS/Session 1 - "Intro".pdf']);
  });

  test('ignores blank lines', () => {
    expect(parseTaskMap('new_path\n\nA/L1/Session 1 - Task.pdf\n\n').size).toBe(1);
  });

  test('rejects a file without a new_path column', () => {
    expect(() => parseTaskMap('<html>Sign in</html>')).toThrow(/new_path/);
  });

  test('rejects a MAP.csv that lists nothing, so the app is never emptied', () => {
    expect(() => parseTaskMap('new_path,original_path\r\n')).toThrow(/no files/);
  });
});
