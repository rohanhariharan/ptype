"use client";

import s from "./PermissionDemo.module.css";

const ROLES = [
  { name: "General", color: "#6b5bd2" },
  { name: "Intern", color: "#b45309" },
  { name: "Researcher", color: "#1d4ed8" },
  { name: "Writer", color: "#0f766e" },
  { name: "Coder", color: "#4338ca" },
  { name: "Critic", color: "#be123c" },
  { name: "Planner", color: "#047857" },
  { name: "Tester", color: "#7c3aed" },
];

/**
 * A desktop crop of the console: the moment an agent stops and asks before it
 * runs something. Static by design — it is a picture of the app, not the app.
 */
export default function PermissionDemo() {
  return (
    <div className={s.frame} role="img" aria-label="proto Engine asking permission to run a command in the project">
      <div className={s.bar}>
        <span className={s.lights} aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
        <span className={s.title}>proto Engine</span>
        <span className={s.path}>~/dev/ptype/api</span>
      </div>

      <div className={s.body}>
        <aside className={s.side} aria-hidden="true">
          <p className={s.sideLabel}>Agents</p>
          {ROLES.map((r) => (
            <span key={r.name} className={`${s.agent} ${r.name === "Coder" ? s.agentOn : ""}`}>
              <i style={{ background: r.color }} />
              {r.name}
            </span>
          ))}
        </aside>

        <div className={s.main}>
          <p className={s.user}>the retry never fires. fix it, then run the tests.</p>

          <p className={s.who}>
            <span className={s.chip}>@Coder</span>
            <span className={s.whoNote}>read 2 files, wrote 1</span>
          </p>

          <p className={s.say}>
            The backoff never re-entered the loop — the counter was reset inside it. It is a
            three-attempt retry now, and the test that caught it passes.
          </p>

          <span className={s.diff}>
            <b>src/fetch.ts</b>
            <em>+12</em>
            <em className={s.minus}>−3</em>
          </span>

          <div className={s.card}>
            <p className={s.cardHead}>proto Engine wants to run a command</p>
            <pre className={s.cmd}>pnpm vitest run retry</pre>
            <p className={s.cardMeta}>in ~/dev/ptype/api · nothing leaves this machine</p>
            <div className={s.actions}>
              <span className={s.allow}>Allow</span>
              <span className={s.quiet}>Always</span>
              <span className={s.quiet}>Deny</span>
            </div>
          </div>

          <p className={s.log}>
            <b>This turn</b>
            <span>2 Read</span>
            <span>1 Write</span>
            <span>1 Run</span>
          </p>

          <div className={s.composer}>
            <span className={s.placeholder}>Ask proto Engine to build something…</span>
            <span className={s.send} aria-hidden="true">↑</span>
          </div>
        </div>
      </div>
    </div>
  );
}
