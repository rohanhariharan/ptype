import { useEffect, useRef, useState, type CSSProperties } from "react";
import PixelPip, { type PipAction, type PipState } from "./PixelPip";

/**
 * Pip's stage on the prompt bar.
 *
 * Sits in the composer box, anchors the sprite to the right, and — while idle —
 * runs a little scene every so often: a goal appears and Pip kicks a ball into
 * it, a butterfly drifts past, or a cloud rains on it. Scenes never run while
 * Pip is thinking, working, done, error or offline.
 */

type Scene = "goal" | "fly" | "rain" | null;

const SCENES: Exclude<Scene, null>[] = ["goal", "fly", "rain"];

export default function PipStage({
  state,
  celebrate,
  enabled = true,
  action = null,
}: {
  state: PipState;
  celebrate?: boolean;
  enabled?: boolean;
  action?: PipAction | null;
}) {
  const stage = useRef<HTMLDivElement>(null);
  const [scene, setScene] = useState<Scene>(null);

  useEffect(() => {
    setScene(null);
    if (!enabled || state !== "idle") return;
    let alive = true;
    let timer = 0;

    const run = () => {
      if (!alive) return;
      setScene(SCENES[Math.floor(Math.random() * SCENES.length)]);
      timer = window.setTimeout(() => {
        if (!alive) return;
        setScene(null);
        timer = window.setTimeout(run, 7000 + Math.random() * 8000);
      }, 3400);
    };

    timer = window.setTimeout(run, 3000 + Math.random() * 5000);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [state, enabled]);

  if (!enabled) return null;

  // the ball has to reach the goal on the far side of the bar
  const width = stage.current?.clientWidth ?? 700;
  const kick = `-${Math.max(120, width - 100)}px`;

  return (
    <div ref={stage} className={`pip-stage${scene ? ` scene-${scene}` : ""}`} data-scene={scene ?? ""} aria-hidden="true">
      <div className="pip-slot">
        <PixelPip state={state} size={28} celebrate={celebrate} action={action} />
      </div>

      {scene === "goal" ? (
        <>
          <svg className="pp-goal" viewBox="0 0 18 12" shapeRendering="crispEdges">
            <path d="M1 11V1h16v10" fill="none" stroke="currentColor" strokeWidth="1" />
            <path
              d="M1 3h16M1 5h16M1 7h16M1 9h16M3 1v10M5 1v10M7 1v10M9 1v10M11 1v10M13 1v10M15 1v10"
              stroke="currentColor"
              strokeWidth=".4"
              opacity=".45"
            />
          </svg>
          <svg
            className="pp-ball"
            viewBox="0 0 6 6"
            shapeRendering="crispEdges"
            style={{ "--kick": kick } as CSSProperties}
          >
            <rect width="6" height="6" rx="1.4" fill="#f4f1e9" />
            <rect x="1" y="1" width="2" height="2" fill="#111" />
            <rect x="3" y="3" width="2" height="2" fill="#111" />
          </svg>
        </>
      ) : null}

      {scene === "fly" ? (
        <svg className="pp-fly" viewBox="0 0 8 6" shapeRendering="crispEdges">
          <rect x="3" y="2" width="2" height="2" fill="#f4f1e9" />
          <rect x="1" y="1" width="2" height="2" style={{ fill: "var(--r4)" }} />
          <rect x="5" y="1" width="2" height="2" style={{ fill: "var(--r4)" }} />
          <rect x="1" y="3" width="2" height="2" style={{ fill: "var(--r4)" }} />
          <rect x="5" y="3" width="2" height="2" style={{ fill: "var(--r4)" }} />
        </svg>
      ) : null}

      {scene === "rain" ? (
        <>
          <svg className="pp-cloud" viewBox="0 0 14 6" shapeRendering="crispEdges">
            <rect x="3" y="1" width="7" height="2" rx="1" fill="currentColor" />
            <rect x="1" y="2" width="12" height="3" rx="1.4" fill="currentColor" />
          </svg>
          <i className="pp-drop a" />
          <i className="pp-drop b" />
          <i className="pp-drop c" />
        </>
      ) : null}
    </div>
  );
}
