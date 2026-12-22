export function Logo({ size = 28 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect x="2" y="4" width="28" height="25" rx="5" fill="#172B4D" />
      <rect x="2" y="4" width="28" height="7" rx="5" fill="#315EFB" />
      <rect x="2" y="8" width="28" height="3" fill="#315EFB" />
      <rect x="9" y="2" width="2.5" height="5" rx="1.25" fill="#FFFFFF" />
      <rect x="20.5" y="2" width="2.5" height="5" rx="1.25" fill="#FFFFFF" />
      <path
        d="M10.5 19.5L14.3 23.2L21.5 15.8"
        stroke="#FFFFFF"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
