import { previewCaption, settings, updateSettings } from '../../../app/services.ts';
import { appBar, button, toast } from '../../../ui/components.ts';
import { h } from '../../../ui/dom.ts';
import { back } from '../../../ui/router.ts';
import { captionPlaceholders, defaultCaptionTemplate } from '../../sending/domain/caption.ts';

export function captionTemplatePage(): HTMLElement {
  const input = h('textarea', { class: 'field__input', rows: 5, 'aria-label': 'Template' });
  input.value = settings().captionTemplate;
  const preview = h('p', { class: 'card preview' });
  const update = () => (preview.textContent = previewCaption(input.value));
  input.addEventListener('input', update);
  update();

  const insert = (placeholder: string) => {
    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? input.value.length;
    input.setRangeText(placeholder, start, end, 'end');
    input.focus();
    update();
  };

  const save = () => {
    const saved = updateSettings({ captionTemplate: input.value.trim() === '' ? defaultCaptionTemplate : input.value });
    if (!saved.ok) return toast(saved.failure.message);
    back();
  };

  return h(
    'div',
    { class: 'page' },
    appBar({
      title: 'Caption template',
      showBack: true,
      actions: [
        button('Reset', () => {
          input.value = defaultCaptionTemplate;
          update();
        }, { variant: 'text' }),
      ],
    }),
    h(
      'main',
      { class: 'content content--padded' },
      h('label', { class: 'field' }, h('span', { class: 'field__label' }, 'Template'), input),
      h(
        'div',
        { class: 'chips' },
        captionPlaceholders.map((p) => h('button', { type: 'button', class: 'chip', onclick: () => insert(p) }, p)),
      ),
      h('h2', { class: 'section-label section-label--flush' }, 'Preview'),
      preview,
      h('p', { class: 'muted small' }, "{date} is the date of the group's nearest class day (today if the class is today)."),
      h('div', { class: 'bottom-bar' }, button('Save', save)),
    ),
  );
}
