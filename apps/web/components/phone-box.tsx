import type { InputHTMLAttributes } from 'react';

/** A box for an Indian mobile number. Typing +91 as well does no harm. */
export function PhoneBox(props: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <span className="phone-box">
      <span aria-hidden="true">
        <svg viewBox="0 0 24 16"><path fill="#ff9933" d="M0 0h24v5.34H0z" /><path fill="#fff" d="M0 5.34h24v5.32H0z" /><path fill="#138808" d="M0 10.66h24V16H0z" /><circle cx="12" cy="8" r="1.9" fill="none" stroke="#000080" strokeWidth=".5" /></svg>
        +91
      </span>
      <input type="tel" autoComplete="tel" maxLength={18} placeholder="Enter your mobile number" {...props} />
    </span>
  );
}
