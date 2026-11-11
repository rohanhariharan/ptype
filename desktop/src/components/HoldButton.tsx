import { useEffect, useRef, useState } from "react";

/**
 * A circular button you must HOLD for `holdMs` to toggle. While held, a
 * rainbow radial progress ring fills; when it completes, it toggles `on`.
 * When on, the button is a solid ink with a white A inside.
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
      <span className="hold-ic" style={{ opacity: on ? 1 : 0.55 + p * 0.45 }}>
        A
      </span>
      {(!on || p > 0) && (
        <svg className="ring" width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
          <circle cx={size / 2} cy={size / 2} r={R} fill="none" stroke="var(--hair-2)" strokeWidth="2.5" />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={R}
            fill="none"
            stroke="var(--ember)"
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
