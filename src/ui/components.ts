import { h, icon, type Child, type IconName } from './dom.ts';
import { back } from './router.ts';

export function appBar(opts: {
  title: Child;
  subtitle?: string;
  showBack?: boolean;
  actions?: Child[];
}): HTMLElement {
  return h(
    'header',
    { class: 'app-bar' },
    opts.showBack && iconButton('back', 'Back', back),
    h('div', { class: 'app-bar__titles' }, h('h1', null, opts.title), opts.subtitle && h('p', null, opts.subtitle)),
    h('div', { class: 'app-bar__actions' }, opts.actions ?? []),
  );
}

export const iconButton = (name: IconName, label: string, onClick: () => void): HTMLButtonElement =>
  h('button', { class: 'icon-button', type: 'button', 'aria-label': label, title: label, onclick: onClick }, icon(name));

export function button(
  label: Child,
  onClick: () => void,
  opts: { variant?: 'filled' | 'outlined' | 'text'; icon?: IconName; disabled?: boolean } = {},
): HTMLButtonElement {
  return h(
    'button',
    { class: `button button--${opts.variant ?? 'filled'}`, type: 'button', disabled: opts.disabled, onclick: onClick },
    opts.icon && icon(opts.icon, 20),
    h('span', null, label),
  );
}

export const spinner = (): HTMLElement => h('span', { class: 'spinner', role: 'progressbar', 'aria-label': 'Loading' });

export const loadingView = (label = 'Loading…'): HTMLElement =>
  h('div', { class: 'center-view' }, spinner(), h('p', { class: 'muted' }, label));

export function messageView(opts: {
  icon: IconName;
  title: string;
  message?: string;
  error?: boolean;
  action?: { label: string; onClick: () => void };
}): HTMLElement {
  return h(
    'div',
    { class: `center-view${opts.error ? ' center-view--error' : ''}` },
    h('div', { class: 'center-view__icon' }, icon(opts.icon, 40)),
    h('h2', null, opts.title),
    opts.message && h('p', { class: 'muted' }, opts.message),
    opts.action && button(opts.action.label, opts.action.onClick, { variant: 'outlined' }),
  );
}

// ------------------------------------------------------------------- toast

let toastTimer: ReturnType<typeof setTimeout> | undefined;

/** Bottom snackbar. Stays until dismissed when `sticky`. */
export function toast(message: string, action?: { label: string; onClick: () => void }, sticky = false) {
  document.querySelector('.toast')?.remove();
  clearTimeout(toastTimer);
  const el = h(
    'div',
    { class: 'toast', role: 'status' },
    h('span', null, message),
    action &&
      h('button', {
        type: 'button',
        class: 'toast__action',
        onclick: () => {
          el.remove();
          action.onClick();
        },
      }, action.label),
  );
  document.body.appendChild(el);
  if (!sticky) toastTimer = setTimeout(() => el.remove(), 5000);
}

// ----------------------------------------------------------------- dialogs

function openDialog<T>(build: (close: (value: T | null) => void) => Child[]): Promise<T | null> {
  return new Promise((resolve) => {
    const dialog = h('dialog', { class: 'dialog' });
    const close = (value: T | null) => {
      dialog.close();
      dialog.remove();
      resolve(value);
    };
    dialog.addEventListener('cancel', (e) => {
      e.preventDefault();
      close(null);
    });
    dialog.append(...build(close).filter((c): c is Node => c instanceof Node));
    document.body.appendChild(dialog);
    dialog.showModal();
  });
}

export function confirmDialog(opts: {
  title: string;
  message: string;
  yes: string;
  no: string;
}): Promise<boolean> {
  return openDialog<boolean>((close) => [
    h('h2', null, opts.title),
    h('p', { class: 'muted' }, opts.message),
    h('div', { class: 'dialog__actions' }, button(opts.no, () => close(false), { variant: 'text' }), button(opts.yes, () => close(true))),
  ]).then((v) => v === true);
}

/** Shows a longer text, e.g. a note. Keeps its line breaks and direction. */
export function textDialog(opts: { title: string; text: string; footnote?: string }): Promise<unknown> {
  return openDialog<never>((close) => [
    h('h2', null, opts.title),
    h('p', { class: 'dialog__text', dir: 'auto' }, opts.text),
    opts.footnote && h('p', { class: 'muted small' }, opts.footnote),
    h('div', { class: 'dialog__actions' }, button('Close', () => close(null), { variant: 'text' })),
  ]);
}

/** Text input dialog. `validate` returns an error message or null. */
export function inputDialog(opts: {
  title: string;
  label: string;
  hint?: string;
  initial?: string;
  inputMode?: 'tel' | 'text';
  validate: (value: string) => string | null;
}): Promise<string | null> {
  return openDialog<string>((close) => {
    const input = h('input', {
      class: 'field__input',
      value: opts.initial ?? '',
      inputmode: opts.inputMode ?? 'text',
      type: opts.inputMode === 'tel' ? 'tel' : 'text',
      autocomplete: 'off',
      'aria-label': opts.label,
    });
    const error = h('p', { class: 'field__error', 'aria-live': 'polite' });
    const submit = () => {
      const message = opts.validate(input.value);
      error.textContent = message ?? '';
      if (message === null) close(input.value);
    };
    input.addEventListener('keydown', (e) => e.key === 'Enter' && submit());
    queueMicrotask(() => input.focus());
    return [
      h('h2', null, opts.title),
      h('label', { class: 'field' }, h('span', { class: 'field__label' }, opts.label), input),
      opts.hint && h('p', { class: 'muted small' }, opts.hint),
      error,
      h('div', { class: 'dialog__actions' }, button('Cancel', () => close(null), { variant: 'text' }), button('Save', submit)),
    ];
  });
}

/** Single-choice list dialog. */
export function choiceDialog(opts: {
  title: string;
  choices: readonly string[];
  selected?: string | null;
}): Promise<string | null> {
  return openDialog<string>((close) => [
    h('h2', null, opts.title),
    h(
      'div',
      { class: 'choice-list' },
      opts.choices.map((c) =>
        h(
          'button',
          { type: 'button', class: `choice${c === opts.selected ? ' choice--selected' : ''}`, onclick: () => close(c) },
          h('span', null, c),
          c === opts.selected && icon('check', 20),
        ),
      ),
    ),
    h('div', { class: 'dialog__actions' }, button('Cancel', () => close(null), { variant: 'text' })),
  ]);
}
