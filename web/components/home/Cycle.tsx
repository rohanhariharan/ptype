"use client";

import { useEffect, useState } from "react";
import s from "@/app/home.module.css";

export default function Cycle({ phrases }: { phrases: string[] }) {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(
      () => setIndex((value) => (value + 1) % phrases.length),
      3200,
    );
    return () => window.clearInterval(timer);
  }, [phrases.length]);

  return (
    <>
      <span className={s.srOnly}>your machine.</span>
      <span key={index} className={s.cycle} aria-hidden="true">
        {phrases[index]}
      </span>
    </>
  );
}
