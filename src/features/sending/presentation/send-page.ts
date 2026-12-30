import {
  buildCaption,
  getGroup,
  getTask,
  recordSent,
  settings,
  sharing,
} from '../../../app/services.ts';
import { isVideoFileName } from '../../../core/utils/file-names.ts';
import { formatSize } from '../../../core/utils/format-size.ts';
import { appBar, button, confirmDialog, messageView, toast } from '../../../ui/components.ts';
import { h, icon } from '../../../ui/dom.ts';
import { navigate } from '../../../ui/router.ts';
import type { Group } from '../../schedule/domain/group.ts';
import { sentName, sessionFiles, type TaskFile } from '../../tasks/domain/tasks.ts';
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
  const assets = sessionFiles(task.session);
  const allFiles = assets.length > 1 ? 'links to the files' : 'a link to the file';
  const recipient = settings().recipientNumber;
  const caption = h('textarea', { class: 'field__input', rows: 5, 'aria-label': 'Caption' });
  caption.value = buildCaption(group, task);

  const fileRows = assets.map((a) =>
    h(
      'li',
      { class: 'file-row' },
      icon(isVideoFileName(a.name) ? 'video' : 'pdf'),
      h(
        'span',
        { class: 'list-item__text' },
        h('span', null, a.name),
        h('span', { class: 'list-item__sub' }, formatSize(a.size)),
      ),
    ),
  );
  /** Opens the chat with one message: the caption and a link to every file. */
  const linkAction = h(
    'div',
    { class: 'send-option' },
    button('Send as link', () => sendAsLink(), { icon: 'send' }),
    h(
      'p',
      { class: 'muted small' },
      recipient === null
        ? `Opens WhatsApp with the caption and ${allFiles}.`
        : `Opens the chat with +${recipient} with the caption and ${allFiles}.`,
    ),
  );

  const view = h(
    'main',
    { class: 'content content--padded' },
    h('ul', { class: 'card file-card' }, fileRows),
    h('label', { class: 'field' }, h('span', { class: 'field__label' }, 'Caption'), caption),
    linkAction,
  );

  /** Opens WhatsApp on the chat with the caption and file links typed in. */
  function sendAsLink() {
    const text = linkMessage(caption.value, assets.map((a) => sharing.linkFor(a)));
    sharing.openChat(recipient, text);
    void confirmSent();
  }

  async function confirmSent() {
    const sent = await confirmDialog({
      title: 'Did you send it?',
      message: 'Tap Yes if you pressed send in WhatsApp. It will be saved to history.',
      yes: 'Yes',
      no: 'No',
    });
    if (!sent) return;
    save();
  }

  function save() {
    const result = recordSent(group, task, caption.value);
    if (!result.ok) {
      toast(result.failure.message, { label: 'Retry', onClick: save }, true);
      return;
    }
    toast(`Saved: ${sentName(task.session)}`);
    navigate('/', { replace: true });
  }

  return view;
}
