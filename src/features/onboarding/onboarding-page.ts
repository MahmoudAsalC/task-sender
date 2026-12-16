import {
  canPromptInstall,
  isInstalled,
  manualInstallHint,
  onInstallStateChange,
  promptInstall,
} from '../../app/install.ts';
import { getInstructors, recipientNumberError, setRecipientNumber, settings, updateSettings } from '../../app/services.ts';
import { button, choiceDialog, inputDialog, loadingView, messageView, toast } from '../../ui/components.ts';
import { h, icon, mount, type IconName } from '../../ui/dom.ts';
import { navigate } from '../../ui/router.ts';

interface Step {
  readonly icon: IconName;
  readonly title: string;
  readonly description: string;
  readonly actionLabel: string;
  /** What was chosen, or null when the step still needs doing. */
  readonly done: () => string | null;
  readonly run: () => Promise<void>;
  readonly optional?: boolean;
}

/** First-launch wizard: instructor → recipient number → install. */
export function onboardingPage(): HTMLElement {
  const root = h('main', { class: 'onboarding' }, loadingView());
  let index = 0;
  let instructors: readonly string[] = [];

  const steps: Step[] = [
    {
      icon: 'event',
      title: 'Who are you?',
      description: 'Your groups come from the shared schedule. Only your regular schedule is used.',
      actionLabel: 'Pick my name',
      done: () => {
        const name = settings().instructorName;
        return name !== null && instructors.includes(name) ? name : null;
      },
      run: async () => {
        const picked = await choiceDialog({ title: 'Who are you?', choices: instructors, selected: settings().instructorName });
        if (picked === null) return;
        const saved = updateSettings({ instructorName: picked });
        if (!saved.ok) toast(saved.failure.message);
      },
    },
    {
      icon: 'phone',
      title: 'Recipient number',
      description: 'The class group admin who forwards the tasks. International format, e.g. 201012345678.',
      actionLabel: 'Enter number',
      done: () => (settings().recipientNumber ? `+${settings().recipientNumber}` : null),
      run: async () => {
        const input = await inputDialog({
          title: 'Recipient number',
          label: 'WhatsApp number',
          initial: settings().recipientNumber ?? '',
          inputMode: 'tel',
          validate: recipientNumberError,
        });
        if (input === null) return;
        const saved = setRecipientNumber(input);
        if (!saved.ok) toast(saved.failure.message);
      },
    },
    {
      icon: 'install',
      title: 'Add it to your home screen',
      description: 'Opens like an app, works offline, and keeps your history on this phone.',
      actionLabel: 'Install',
      optional: true,
      done: () => (isInstalled() ? 'Installed' : null),
      run: async () => {
        if (canPromptInstall()) await promptInstall();
        else toast(manualInstallHint(), undefined, true);
      },
    },
  ];

  function render() {
    const step = steps[index]!;
    const done = step.done();
    const isLast = index === steps.length - 1;
    mount(
      root,
      h('div', { class: 'progress', role: 'progressbar', 'aria-valuenow': index + 1, 'aria-valuemax': steps.length },
        h('span', { class: 'progress__bar', style: `width:${((index + 1) / steps.length) * 100}%` })),
      h('p', { class: 'muted small' }, `Step ${index + 1} of ${steps.length}`),
      h(
        'section',
        { class: 'onboarding__step' },
        h('div', { class: 'onboarding__icon' }, icon(step.icon, 48)),
        h('h1', null, step.title),
        h('p', { class: 'muted' }, step.description),
        step.icon === 'install' && !canPromptInstall() && !isInstalled() && h('p', { class: 'hint' }, manualInstallHint()),
        button(done === null ? step.actionLabel : 'Change', () => void step.run().then(render), {
          variant: 'outlined',
          icon: done === null ? step.icon : 'check',
        }),
        done !== null && h('p', { class: 'onboarding__done' }, icon('check', 18), done),
      ),
      h(
        'div',
        { class: 'onboarding__nav' },
        index > 0 ? button('Back', () => { index--; render(); }, { variant: 'text' }) : h('span'),
        button(isLast ? (done === null && step.optional ? 'Skip' : 'Finish') : 'Next', () => void next(), {
          disabled: done === null && !step.optional,
        }),
      ),
    );
  }

  async function next() {
    if (index < steps.length - 1) {
      index++;
      render();
      return;
    }
    const saved = updateSettings({ onboardingDone: true });
    if (!saved.ok) return toast(saved.failure.message);
    navigate('/', { replace: true });
  }

  void getInstructors().then((result) => {
    if (!result.ok) {
      mount(root, messageView({ icon: 'cloudOff', title: "Can't load the schedule", message: result.failure.message, error: true,
        action: { label: 'Retry', onClick: () => location.reload() } }));
      return;
    }
    instructors = result.value;
    render();
  });
  const stop = onInstallStateChange(() => (root.isConnected ? render() : stop()));
  return h('div', { class: 'page' }, root);
}
