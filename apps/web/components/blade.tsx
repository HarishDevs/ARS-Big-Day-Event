/** The red blade that crosses the A in the ARS logo. */
export function Blade({ colour = '#d8182d', ground = '#fff' }: { colour?: string; ground?: string }) {
  return (
    <svg className="blade" viewBox="0 0 100 20" preserveAspectRatio="none" aria-hidden="true">
      <path d="M0 8C28 15 68 15 100 2V20H0Z" fill={ground} />
      <path d="M0 5C28 12 68 12 100 0L98.5 11C68 18 28 15 0 5Z" fill={colour} />
    </svg>
  );
}
