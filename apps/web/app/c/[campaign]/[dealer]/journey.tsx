'use client';
import { Icon } from '@/components/icon';
import { useWords } from '@/lib/language';

const STEPS = ['Mobile number', 'Your details', 'Spin & play'] as const;
/** Where the customer is on the way to the wheel. */
export function Journey({ at }: { at: number }) {
  const { t } = useWords();
  return (
    <ol className="journey" aria-label={t('Progress')}>
      {STEPS.map((label, i) => (
        <li key={label} className={i + 1 < at ? 'done' : undefined} aria-current={i + 1 === at ? 'step' : undefined}>
          <i>{i + 1 < at ? <Icon name="check" /> : i + 1}</i><span>{t(label)}{i + 1 < at && <span className="hidden"> {t('(done)')}</span>}</span>
        </li>
      ))}
    </ol>
  );
}
