'use client';
import { useEffect, useRef, type ReactNode } from 'react';

/** Moves focus here when a step opens, so everyone starts at the top of it and screen readers announce it. */
export function StepTitle({ children }: { children: ReactNode }) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => { title.current?.focus({ preventScroll: true }); scrollTo(0, 0); }, []);
  return <h1 ref={title} tabIndex={-1}>{children}</h1>;
}
export function Terms({ text }: { text: string | null }) {
  return <details><summary>Terms and conditions</summary><p className="long">{text ?? 'Please ask at the dealer.'}</p></details>;
}
export function Privacy() {
  return (
    <details><summary>How your details are used</summary>
      <p className="long">ARS Green Steel uses your name, mobile number and answers to run this campaign, to hold your gift, and to contact you about your enquiry. The dealer&apos;s staff see your name and only the last four digits of your number.</p>
    </details>
  );
}
