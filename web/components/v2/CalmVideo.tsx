"use client";

import { useEffect, useRef } from "react";

/**
 * Background footage that only moves when it is on screen and the person
 * has not asked for reduced motion. The poster is the still fallback.
 */
export default function CalmVideo({
  src,
  poster,
  className,
}: {
  src: string;
  poster: string;
  className?: string;
}) {
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = ref.current;
    if (!video) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (reduced.matches) {
      video.pause();
      return;
    }

    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          video.play().catch(() => {});
        } else {
          video.pause();
        }
      },
      { threshold: 0.02 },
    );
    io.observe(video);

    const onPreference = () => {
      if (reduced.matches) video.pause();
      else video.play().catch(() => {});
    };
    reduced.addEventListener("change", onPreference);

    return () => {
      io.disconnect();
      reduced.removeEventListener("change", onPreference);
    };
  }, []);

  return (
    <video
      ref={ref}
      className={className}
      src={src}
      poster={poster}
      muted
      loop
      playsInline
      autoPlay
      preload="metadata"
      aria-hidden="true"
      tabIndex={-1}
    />
  );
}
