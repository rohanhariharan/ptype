"use client";

import s from "./AutonomyDemo.module.css";

/**
 * One smooth demonstration: the pointer opens the robot chip, picks Self
 * prompting, and the composer turns autonomous. Everything runs from one
 * ten second CSS timeline, so the parts stay in step and it needs no JS.
 */

function Robot() {
  const rows = [
    "....#....",
    "..#####..",
    ".#.....#.",
    ".#.#.#.#.",
    ".#.....#.",
    ".#######.",
    "..#...#..",
  ];
  return (
    <svg viewBox="0 0 9 7" width="18" height="14" shapeRendering="crispEdges" aria-hidden="true">
      {rows.map((row, y) =>
        [...row].map((ch, x) =>
          ch === "#" ? <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill="currentColor" /> : null,
        ),
      )}
    </svg>
  );
}

function Cursor() {
  return (
    <svg className={s.cursor} viewBox="0 0 20 28" width="20" height="28" aria-hidden="true">
      <path
        d="M2 1.6 L2 22.4 L7.2 17.2 L11 26 L15.2 24 L11.4 15.4 L18.2 15.2 Z"
        fill="#141414"
        stroke="#ffffff"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default function AutonomyDemo() {
  return (
    <div className={s.frame} aria-hidden="true">
      <div className={s.scale}>
        <div className={s.app}>
          <div className={s.msg}>
            <span className={s.msgWho}>You</span>
            <p>Finish the settings page, then close the task.</p>
          </div>

          <div className={s.composer}>
            <span className={s.prompt}>Ask Typecode anything</span>
            <span className={s.chip}>
              <Robot />
            </span>
          </div>

          <span className={s.pill}>
            <Robot />
            <span>Autonomous</span>
          </span>

          <div className={s.pop}>
            <div className={s.head}>
              <span>Agent autonomy</span>
              <span className={s.count}>
                <span className={s.countA}>1 / 3</span>
                <span className={s.countB}>3 / 3</span>
              </span>
            </div>

            <div className={s.segs}>
              {[0, 1, 2].map((g) => (
                <span key={g} className={`${s.seg}${g === 0 ? ` ${s.segBase}` : ""}`}>
                  {Array.from({ length: 6 }, (_, i) => (
                    <i key={i} />
                  ))}
                </span>
              ))}
            </div>

            <ul className={s.rows}>
              <li className={s.row}>
                <i className={s.dot} />
                Agent loop
              </li>
              <li className={s.row}>
                <i className={s.dot} />
                Semi-autonomous
              </li>
              <li className={`${s.row} ${s.rowSelf}`}>
                <i className={`${s.dot} ${s.dotSelf}`} />
                Self prompting
              </li>
            </ul>

            <div className={s.desc}>
              <p className={s.descA}>One turn at a time. Typecode answers and stops.</p>
              <p className={s.descB}>Typecode writes its own next prompt and starts again.</p>
            </div>
          </div>

          <span className={s.rippleChip} />
          <span className={s.rippleRow} />

          <Cursor />
        </div>
      </div>
    </div>
  );
}
