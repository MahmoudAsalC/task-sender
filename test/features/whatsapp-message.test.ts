import { describe, expect, test } from 'vitest';

import { linkMessage, whatsappChatUrl } from '../../src/features/sending/domain/whatsapp-message.ts';

const base = 'https://mahmoudasalc.github.io/task-sender/content/tasks';

describe('linkMessage', () => {
  test('puts the caption first, then a line per file with its link', () => {
    expect(
      linkMessage('📘 Python\nTask: Session 3', [
        { name: 'Session 3.pdf', url: `${base}/Python/L1/Session%203.pdf?v=abc123` },
      ]),
    ).toBe(`📘 Python\nTask: Session 3\n\n📄 Session 3.pdf\n${base}/Python/L1/Session%203.pdf?v=abc123`);
  });

  test('puts the task and the summary links in one message', () => {
    const text = linkMessage('Task: Session 3', [
      { name: 'Session 3 - Task.pdf', url: 'https://x/task.pdf' },
      { name: 'Session 3 - Summary.pdf', url: 'https://x/summary.pdf' },
    ]);
    expect(text).toBe(
      'Task: Session 3\n\n📄 Session 3 - Task.pdf\nhttps://x/task.pdf\n\n📄 Session 3 - Summary.pdf\nhttps://x/summary.pdf',
    );
  });

  test('marks the task video with a film icon', () => {
    const text = linkMessage('Task 1', [
      { name: 'Task 1.pdf', url: 'https://x/Task%201.pdf' },
      { name: 'Task 1.mp4', url: 'https://x/Task%201.mp4' },
    ]);
    expect(text).toBe('Task 1\n\n📄 Task 1.pdf\nhttps://x/Task%201.pdf\n\n🎬 Task 1.mp4\nhttps://x/Task%201.mp4');
  });

  test('sends only the links when the caption is empty', () => {
    expect(linkMessage('  ', [{ name: 'a.pdf', url: 'https://x/a.pdf' }])).toBe('📄 a.pdf\nhttps://x/a.pdf');
  });
});

describe('whatsappChatUrl', () => {
  test('opens the WhatsApp app on the recipient chat with the text', () => {
    expect(whatsappChatUrl('201070842466', 'Hi & bye\nhttps://x/a b.pdf')).toBe(
      'whatsapp://send?phone=201070842466&text=Hi%20%26%20bye%0Ahttps%3A%2F%2Fx%2Fa%20b.pdf',
    );
  });

  test('lets WhatsApp ask for the chat without a number', () => {
    expect(whatsappChatUrl(null, 'Hi')).toBe('whatsapp://send?text=Hi');
  });
});
