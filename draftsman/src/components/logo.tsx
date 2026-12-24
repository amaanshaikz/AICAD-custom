/** App mark: a drafting square over a grid. */
export function Logo({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden>
      <rect x="1" y="1" width="22" height="22" rx="6" fill="#2f5bd3" />
      <path d="M6 18V6l12 12H6Z" stroke="#fff" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M6 12h3M6 15h1.5M9 18v-1.5M12 18v-3" stroke="#fff" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}
