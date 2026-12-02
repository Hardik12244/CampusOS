export function SparkSticker({ className = "h-8 w-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
      <path
        d="M24 4L28.8 17.2L42 20L30.8 28.4L34 42L24 34L14 42L17.2 28.4L6 20L19.2 17.2L24 4Z"
        fill="#C8F36A"
        stroke="#171717"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <circle cx="21" cy="22" r="1.6" fill="#171717" />
      <circle cx="27" cy="22" r="1.6" fill="#171717" />
      <path
        d="M21.5 26.5C22.8 27.7 25.2 27.7 26.5 26.5"
        stroke="#171717"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function CampusCardSticker({ className = "h-20 w-20" }: { className?: string }) {
  return (
    <svg viewBox="0 0 96 96" fill="none" className={className} aria-hidden="true">
      <rect
        x="10"
        y="22"
        width="76"
        height="54"
        rx="14"
        fill="#DCEEFF"
        stroke="#171717"
        strokeWidth="2.5"
      />
      <rect
        x="20"
        y="34"
        width="20"
        height="20"
        rx="6"
        fill="#C8F36A"
        stroke="#171717"
        strokeWidth="2"
      />
      <circle cx="30" cy="42" r="4" fill="#171717" />
      <path
        d="M24 52C25.5 48.5 34.5 48.5 36 52"
        stroke="#171717"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <rect x="48" y="36" width="28" height="6" rx="3" fill="#171717" />
      <rect x="48" y="47" width="20" height="5" rx="2.5" fill="#171717" fillOpacity="0.35" />
      <circle cx="76" cy="20" r="10" fill="#FFF0A8" stroke="#171717" strokeWidth="2.2" />
      <path
        d="M72 20L74.8 22.8L80.5 17"
        stroke="#171717"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function EnvelopeSticker({ className = "h-20 w-20" }: { className?: string }) {
  return (
    <svg viewBox="0 0 96 96" fill="none" className={className} aria-hidden="true">
      <rect
        x="12"
        y="24"
        width="72"
        height="48"
        rx="14"
        fill="#E9DFFF"
        stroke="#171717"
        strokeWidth="2.5"
      />
      <path
        d="M16 30L48 52L80 30"
        stroke="#171717"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="74" cy="24" r="11" fill="#C8F36A" stroke="#171717" strokeWidth="2.2" />
      <path d="M74 19V29M69 24H79" stroke="#171717" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

export function CelebrationSticker({ className = "h-20 w-20" }: { className?: string }) {
  return (
    <svg viewBox="0 0 96 96" fill="none" className={className} aria-hidden="true">
      <circle cx="48" cy="48" r="32" fill="#C8F36A" stroke="#171717" strokeWidth="2.5" />
      <path
        d="M34 49L44 59L63 38"
        stroke="#171717"
        strokeWidth="3.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="18" cy="24" r="5" fill="#FFF0A8" stroke="#171717" strokeWidth="2" />
      <circle cx="80" cy="28" r="4" fill="#FFB6B6" stroke="#171717" strokeWidth="2" />
      <circle cx="77" cy="74" r="5" fill="#E9DFFF" stroke="#171717" strokeWidth="2" />
    </svg>
  );
}
