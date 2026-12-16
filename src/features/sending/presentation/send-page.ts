import {
  buildCaption,
  getGroup,
  getTask,
  recordSent,
  settings,
  sharing,
} from '../../../app/services.ts';
import { formatSize } from '../../../core/utils/format-size.ts';
import { appBar, button, confirmDialog, loadingView, messageView, toast } from '../../../ui/components.ts';
import { h, icon, mount } from '../../../ui/dom.ts';
import { navigate } from '../../../ui/router.ts';
import type { Group } from '../../schedule/domain/group.ts';
import type { TaskAsset, TaskFile } from '../../tasks/domain/tasks.ts';
import { linkMessage } from '../domain/whatsapp-message.ts';

/** Preview & send. Goes back to My Groups once the send is saved to history. */
export async function sendPage([key, taskPath]: readonly string[]): Promise<HTMLElement> {
  const [group, task] = await Promise.all([getGroup(key!), getTask(taskPath!)]);
  const bar = appBar({ title: 'Preview & send', showBack: true });
  if (!group.ok || !task.ok) {
    const message = !group.ok ? group.failure.message : !task.ok ? task.failure.message : '';
    return h(
      'div',
      { class: 'page' },
      bar,
      messageView({
        icon: 'pdf',
        title: "Can't send this task",
        message,
        error: true,
        action: { label: 'Back to my groups', onClick: () => navigate('/', { replace: true }) },
      }),
    );
  }
  return h('div', { class: 'page' }, bar, sendView(group.value, task.value));
}

function sendView(group: Group, task: TaskFile): HTMLElement {
  const assets: readonly TaskAsset[] = [task.session, ...task.session.attachments];
  const recipient = settings().recipientNumber;
  const caption = h('textarea', { class: 'field__input', rows: 5, 'aria-label': 'Caption' });
  caption.value = buildCaption(group, task);

  const fileRows = assets.map((a, i) =>
    h(
      'li',
      { class: 'file-row' },
      icon(i === 0 ? 'pdf' : 'video'),
      h(
        'span',
        { class: 'list-item__text' },
        h('span', null, a.name),
        h('span', { class: 'list-item__sub' }, i === 0 ? formatSize(a.size) : `${formatSize(a.size)} · sent after the PDF`),
      ),
    ),
  );
  /** Sending the file itself through the share sheet (needs the file first). */
  const actions = h('div', { class: 'send-actions' }, loadingView('Getting the files ready…'));

  /** Files ready to share, in send order. */
  let files: File[] = [];
  /** Index of the next file to share. */
  let step = 0;

  /** Main action: opens the chat straight away with the caption and file links. */
  const linkAction = h(
    'div',
    { class: 'send-option' },
    button('Send as link', () => sendAsLink(), { icon: 'send' }),
    h(
      'p',
      { class: 'muted small' },
      recipient === null
        ? 'Opens WhatsApp with the caption and a link to the file.'
        : `Opens the chat with +${recipient} with the caption and a link to the file.`,
    ),
  );

  const view = h(
    'main',
    { class: 'content content--padded' },
    h('ul', { class: 'card file-card' }, fileRows),
    h('label', { class: 'field' }, h('span', { class: 'field__label' }, 'Caption'), caption),
    linkAction,
    h('h2', { class: 'section-label section-label--flush' }, 'Or send the file itself'),
    actions,
  );

  async function prepare() {
    mount(actions, loadingView('Getting the files ready…'));
    const results = await Promise.all(assets.map((a) => sharing.prepare(a)));
    const failed = results.find((r) => !r.ok);
    if (failed !== undefined && !failed.ok) {
      mount(actions, h('p', { class: 'error-text' }, failed.failure.message), button('Try again', () => void prepare(), { icon: 'refresh' }));
      return;
    }
    files = results.flatMap((r) => (r.ok ? [r.value] : []));
    step = 0;
    renderActions();
  }

  function renderActions() {
    if (!sharing.canShare(files[0]!)) {
      renderFallback();
      return;
    }
    const isVideo = step > 0;
    mount(
      actions,
      isVideo &&
        h('div', { class: 'banner', role: 'status' }, icon('check', 20), h('span', null, 'PDF shared. Now send the video to the same chat.')),
      button(isVideo ? 'Send the video' : 'Send the PDF file', () => void shareNext(), {
        // The video step is the one thing left to do, so it leads.
        variant: isVideo ? 'filled' : 'outlined',
        icon: isVideo ? 'video' : 'share',
      }),
      !isVideo &&
        h(
          'p',
          { class: 'muted small' },
          recipient === null
            ? 'Pick WhatsApp in the share sheet, then the chat.'
            : `Pick WhatsApp in the share sheet, then the chat with +${recipient}.`,
          ' The caption is copied: in WhatsApp, long-press the message box, tap Paste, then send.',
        ),
      isVideo && button('Skip the video', () => void confirmSent(), { variant: 'text' }),
      !isVideo && button('WhatsApp not in the list?', () => renderFallback(true), { variant: 'text' }),
    );
  }

  /** Opens WhatsApp on the chat with the caption and file links typed in. */
  function sendAsLink() {
    const text = linkMessage(caption.value, assets.map((a) => sharing.linkFor(a)));
    sharing.openChat(recipient, text);
    void confirmSent();
  }

  /** Runs straight from the tap: iPhone only allows sharing right after one. */
  async function shareNext() {
    const file = files[step]!;
    if (step === 0) sharing.copy(caption.value);
    const result = await sharing.share(file);
    if (!result.ok) {
      toast(result.failure.message);
      return;
    }
    if (result.value === 'cancelled') return;
    step++;
    if (step < files.length) renderActions();
    else await confirmSent();
  }

  /**
   * Without file sharing (desktop), or when WhatsApp is missing from the
   * share sheet: save the files, open the chat, attach them there.
   */
  function renderFallback(chosen = false) {
    mount(
      actions,
      h(
        'p',
        { class: 'muted small' },
        chosen
          ? 'Save the files to the phone, open the chat, then attach them with 📎 → Document.'
          : "This browser can't share files to WhatsApp. Save the files, then attach them in the chat.",
      ),
      files.map((f, i) => button(`Save ${i === 0 ? 'the PDF' : 'the video'}`, () => sharing.download(f), { variant: 'outlined', icon: 'download' })),
      recipient !== null &&
        button(`Open the chat with +${recipient}`, () => {
          sharing.copy(caption.value);
          sharing.openChat(recipient, caption.value);
        }, { variant: 'outlined', icon: 'send' }),
      button('I sent it', () => void confirmSent()),
      chosen && button('Back to the share sheet', renderActions, { variant: 'text' }),
    );
  }

  async function confirmSent() {
    const sent = await confirmDialog({
      title: 'Did you send it?',
      message: 'Tap Yes if you pressed send in WhatsApp. It will be saved to history.',
      yes: 'Yes',
      no: 'No',
    });
    if (!sent) {
      step = 0;
      // "Send as link" can be used before the files are ready; then the
      // file section is still loading and renders itself when done.
      if (files.length > 0) renderActions();
      return;
    }
    save();
  }

  function save() {
    const result = recordSent(group, task, caption.value);
    if (!result.ok) {
      toast(result.failure.message, { label: 'Retry', onClick: save }, true);
      return;
    }
    toast(`Saved: ${task.session.name}`);
    navigate('/', { replace: true });
  }

  void prepare();
  return view;
}
