'use client';
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { Icon, type IconName } from '@/components/icon';

/** Moves focus here when a step opens, so everyone starts at the top of it and screen readers announce it. */
export function StepTitle({ icon, wordy, children }: { icon?: IconName; /** Smaller, for a name with a very long word. */ wordy?: boolean; children: ReactNode }) {
  const title = useRef<HTMLHeadingElement>(null);
  // Before the step is drawn: moving the focus later could take it from someone who is already typing.
  useLayoutEffect(() => { title.current?.focus({ preventScroll: true }); scrollTo(0, 0); }, []);
  const heading = <h1 ref={title} tabIndex={-1} className={wordy ? 'wordy' : undefined}>{children}</h1>;
  return icon ? <div className="card-title"><Icon name={icon} />{heading}</div> : heading;
}
export function Terms({ text }: { text: string | null }) {
  return <details><summary>Terms and conditions</summary><p className="long">{text ?? 'Please ask at the dealer.'}</p></details>;
}
export function Privacy({ text }: { text: string }) {
  return <details><summary>How your details are used</summary><p className="long">{text}</p></details>;
}
