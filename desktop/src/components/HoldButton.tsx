import { useEffect, useRef, useState } from "react";

/**
 * A circular button you must HOLD for `holdMs` to toggle. While held, a
 * rainbow radial progress ring fills; when it completes, it toggles `on`.
 * When on, the button is the Pip rainbow with a white sparkle inside.
 */
export default function HoldButton({
  on,
  onToggle,
  holdMs = 3000,
  size = 44,
}: {
  on: boolean;
  onToggle: () => void;
  holdMs?: number;
  size?: number;
}) {
  const [p, setP] = useState(0); // 0..1 fill progress while holding
  const raf = useRef(0);
  const t0 = useRef(0);
  const fired = useRef(false);

  const start = () => {
    if (raf.current) return;
    fired.current = false;
    t0.current = performance.now();
    const tick = () => {
      const e = (performance.now() - t0.current) / holdMs;
      if (e >= 1) {
        raf.current = 0;
        setP(0);
        if (!fired.current) {
          fired.current = true;
          onToggle();
        }
        return;
      }
      setP(e);
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
  };

  const cancel = () => {
    if (raf.current) cancelAnimationFrame(raf.current);
    raf.current = 0;
    if (!fired.current) setP(0);
  };

  useEffect(() => () => {
    if (raf.current) cancelAnimationFrame(raf.current);
  }, []);

  const R = size / 2 - 3;
  const CIRC = 2 * Math.PI * R;

  return (
    <button
      type="button"
      className={`hold-btn${on ? " on" : ""}`}
      style={{ width: size, height: size }}
      title={on ? "automode is ON — hold 3s to turn it off" : "hold 3s to turn automode on"}
      onPointerDown={start}
      onPointerUp={cancel}
      onPointerLeave={cancel}
      onPointerCancel={cancel}
      onContextMenu={(e) => e.preventDefault()}
    >
      {on ? (
        <span className="hold-on">
          <svg viewBox="0 0 24 24" className="sparkle" aria-hidden="true">
            <path d="M12 2 L13.8 9.4 L22 12 L13.8 14.6 L12 22 L10.2 14.6 L2 12 L10.2 9.4 Z" fill="#ffffff" />
          </svg>
        </span>
      ) : (
        <span className="hold-ic" style={{ opacity: 0.5 + p * 0.5 }}>
          {p > 0 ? "✦" : "◌"}
        </span>
      )}
      {(!on || p > 0) && (
        <svg className="ring" width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
          <defs>
            <linearGradient id="hold-rainbow" x1="0" y1="0" x2={size} y2={size} gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#ffb59e" />
              <stop offset="25%" stopColor="#ffe2a0" />
              <stop offset="50%" stopColor="#b7f0c8" />
              <stop offset="75%" stopColor="#a6e8ff" />
              <stop offset="100%" stopColor="#c3b8ff" />
            </linearGradient>
          </defs>
          <circle
            cx={size / 2}
            cy={size / 2}
            r={R}
            fill="none"
            stroke={on ? "rgba(255,255,255,0.4)" : "var(--hair-2)"}
            strokeWidth="2.5"
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={R}
            fill="none"
            stroke={on ? "#ffffff" : "url(#hold-rainbow)"}
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeDasharray={CIRC}
            strokeDashoffset={CIRC * (1 - p)}
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
          />
        </svg>
      )}
    </button>
  );
}
