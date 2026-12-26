'use client';
import { Notice } from './notice';

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <Notice title="Something went wrong" icon="alert">
      <p>Please try again. If it keeps happening, ask the dealer for help.</p>
      <button type="button" className="button" onClick={reset}>Try again</button>
    </Notice>
  );
}
