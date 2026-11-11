import type { Action } from "../lib/types";
import { ActionRows, type WorkLogAction } from "./WorkLog";

/** The agent's trajectory as a quiet timeline. No tool icons and no shimmer:
 *  a verb, its target, a result, and the elapsed time for thoughts. */
export default function Trajectory({ actions }: { actions: Action[] }) {
  if (!actions.length) return null;
  const rows: WorkLogAction[] = actions.map((action) => ({
    tool: action.tool ?? action.kind,
    text: action.label,
    kind: action.kind,
    args: action.args,
    result: action.result,
    ms: action.ms,
  }));
  return (
    <div className="worklog-body worklog-standalone">
      <ActionRows actions={rows} />
    </div>
  );
}
