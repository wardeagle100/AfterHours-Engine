/** Text/SVG payment-method badges (no trademarked logo files). */
export function PaymentBadges() {
  const base =
    "inline-flex items-center gap-1.5 rounded-md border border-[rgba(232,184,125,0.22)] bg-[rgba(255,255,255,0.04)] px-2 py-1 text-[10.5px] font-medium tracking-wide text-[rgba(244,236,228,0.78)]";
  return (
    <ul
      className="flex flex-wrap items-center justify-center gap-2"
      aria-label="Accepted payment methods"
    >
      <li className={base}>
        <svg width="11" height="13" viewBox="0 0 11 13" fill="none" aria-hidden>
          <path d="M5.6 2.6c.6-.7 1-1.6.9-2.6-.9.1-1.9.6-2.5 1.3-.5.6-1 1.6-.9 2.5 1 .1 1.9-.5 2.5-1.2Z" fill="currentColor" />
          <path d="M8.6 6.9c0-1.6 1.3-2.4 1.4-2.4-.8-1.1-2-1.3-2.4-1.3-1-.1-2 .6-2.5.6-.5 0-1.3-.6-2.2-.6C1.7 3.2.5 4 .5 6.2c0 2.9 2.6 6.4 4 6.4.6 0 1.2-.4 2-.4s1.2.4 2 .4c1.5 0 2.6-2.4 2.9-3.2-1.7-.7-1.8-2.3-1.8-2.5Z" fill="currentColor" />
        </svg>
        Apple Pay
      </li>
      <li className={base}>
        <svg width="13" height="13" viewBox="0 0 13 13" fill="none" aria-hidden>
          <circle cx="6.5" cy="6.5" r="5.6" stroke="currentColor" strokeWidth="1.3" />
          <path d="M6.6 6.5h3.4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
          <path d="M9.6 6.5a3.1 3.1 0 1 1-.9-2.2" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
        </svg>
        Google Pay
      </li>
      <li className={base}>
        <svg width="14" height="11" viewBox="0 0 14 11" fill="none" aria-hidden>
          <rect x="0.7" y="0.7" width="12.6" height="9.6" rx="1.8" stroke="currentColor" strokeWidth="1.3" />
          <path d="M0.9 3.6h12.2" stroke="currentColor" strokeWidth="1.5" />
          <path d="M2.4 7.6h3" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
        </svg>
        Card
      </li>
    </ul>
  );
}
