"use client";

import { useEffect, useRef, useState } from "react";

/**
 * The product shot. Uses /device/dot-1-pro.png when the render is on disk and
 * falls back to the ink drawing, so the page never shows a broken image.
 */
export default function ProductShot({
  alt,
  className,
}: {
  alt: string;
  className?: string;
}) {
  const ref = useRef<HTMLImageElement>(null);
  const [missing, setMissing] = useState(false);

  // A 404 that lands before hydration never reaches React's onError, so check
  // the element once it mounts.
  useEffect(() => {
    const img = ref.current;
    if (img && img.complete && img.naturalWidth === 0) setMissing(true);
  }, []);

  if (missing) {
    return (
      <svg
        className={className}
        viewBox="230 195 1000 420"
        role="img"
        aria-label={alt}
        fill="none"
        stroke="currentColor"
        strokeLinejoin="round"
      >
        <title>Dot 1 Pro</title>
        <g strokeWidth="1.3" strokeOpacity="0.55">
          <path d="M300 330 L980 330 L1130 405 L1130 520 L460 520 L300 445 Z" />
          <path d="M300 330 L460 405 L1130 405" />
          <path d="M980 330 L980 445 L1130 520" />
        </g>
        <g strokeWidth="1" strokeOpacity="0.26">
          {Array.from({ length: 23 }, (_, i) => {
            const x = 300 + i * 30;
            return <path key={i} d={`M${x} 330 L${x + 160} 405`} />;
          })}
        </g>
        <g fill="currentColor" stroke="none">
          {Array.from({ length: 9 }, (_, i) => {
            const col = i % 3;
            const row = Math.floor(i / 3);
            return (
              <rect
                key={i}
                x={620 + col * 21}
                y={445 + row * 21}
                width="14"
                height="14"
                fillOpacity={i === 4 ? 0.22 : 0.6}
              />
            );
          })}
        </g>
        <g transform="matrix(1,0.47,0,1,980,330)" strokeWidth="1.3" strokeOpacity="0.55">
          <rect x="10" y="12" width="52" height="40" rx="2" />
          <path
            d="M17 44 L17 36 L21 36 L21 44 M25 44 L25 36 L29 36 L29 44 M33 44 L33 36 L37 36 L37 44 M41 44 L41 36 L45 36 L45 44 M49 44 L49 36 L55 36 L55 44"
            strokeWidth="1"
          />
          <circle cx="96" cy="32" r="10" />
          <circle cx="96" cy="32" r="3.4" fill="currentColor" fillOpacity="0.28" stroke="none" />
          <circle cx="33" cy="82" r="11" />
          <path d="M33 75.5 L33 82" strokeLinecap="round" />
          <path d="M27.5 79 A7.5 7.5 0 1 0 38.5 79" strokeLinecap="round" />
        </g>
        <ellipse cx="720" cy="534" rx="366" ry="20" fill="currentColor" fillOpacity="0.05" stroke="none" />
      </svg>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      ref={ref}
      className={className}
      src="/device/dot-1-pro.png"
      alt={alt}
      width={1536}
      height={1024}
      onError={() => setMissing(true)}
    />
  );
}
