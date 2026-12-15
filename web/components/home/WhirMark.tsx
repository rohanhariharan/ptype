export default function WhirMark({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 48 48" aria-hidden="true">
      <defs>
        <linearGradient id="whir-face" x1="0" y1="0" x2="0.2" y2="1">
          <stop offset="0" stopColor="#86a8e4" />
          <stop offset="0.55" stopColor="#3f63a1" />
          <stop offset="1" stopColor="#274069" />
        </linearGradient>
        <linearGradient id="whir-gloss" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.36" />
          <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
      </defs>

      <rect x="1" y="1" width="46" height="46" rx="13" fill="url(#whir-face)" />
      <rect x="1" y="1" width="46" height="46" rx="13" fill="url(#whir-gloss)" />
      <rect
        x="1.5"
        y="1.5"
        width="45"
        height="45"
        rx="12.5"
        fill="none"
        stroke="#ffffff"
        strokeOpacity="0.34"
      />

      <rect x="10" y="12" width="7.4" height="24" rx="2.2" fill="#f4f7fc" fillOpacity="0.92" />
      <rect x="20.3" y="12" width="7.4" height="24" rx="2.2" fill="#d7f45c" />
      <rect x="30.6" y="12" width="7.4" height="24" rx="2.2" fill="#f4f7fc" fillOpacity="0.46" />
    </svg>
  );
}
