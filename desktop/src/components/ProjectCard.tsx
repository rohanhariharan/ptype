import type { ProjectCard as ProjectCardData } from "../lib/types";

/** A small project card Pip can drop into the conversation. */
export default function ProjectCard({ card }: { card: ProjectCardData }) {
  const pct = card.total ? Math.round((card.done / card.total) * 100) : 0;
  const open = Math.max(0, card.total - card.done);
  return (
    <div className="pcard">
      <div className="pcard-top">
        <span className="pcard-kicker">project</span>
        {card.git ? <span className="pcard-hash mono">{card.git}</span> : null}
      </div>
      <div className="pcard-title">{card.title}</div>
      {card.description ? <p className="pcard-desc">{card.description}</p> : null}
      <div className="pcard-foot">
        <div className="bar">
          <i style={{ width: `${pct}%` }} />
        </div>
        <span className="pcard-stat mono">
          {card.done}/{card.total} · {open ? `${open} open` : "all done"}
        </span>
      </div>
    </div>
  );
}
