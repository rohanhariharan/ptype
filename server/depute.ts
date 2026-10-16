import type { JobPreset, Pip } from '../os';

type PresetRef = Pick<JobPreset, 'key' | 'label' | 'prompt'>;

/**
 * Deputation. Before a loop does any work it consults the pips list and hands
 * each pip a role off its stated job — builder pips build, tester pips test —
 * so the run is staffed by the little workers the person actually configured.
 */
export type Role = 'builder' | 'tester' | 'scout' | 'planner';

const ROLE_PATTERNS: Array<{ role: Role; re: RegExp }> = [
  { role: 'tester', re: /\b(test|tester|qa|verif|check|review|audit|inspect|quality)\w*/i },
  { role: 'scout', re: /\b(scout|research|explore|investigat|survey|find|search|look|recon)\w*/i },
  { role: 'planner', re: /\b(plan|planner|roadmap|organi[sz]e|schedule|breakdown|break down|design|architect)\w*/i },
  { role: 'builder', re: /\b(build|builder|write|code|implement|engineer|develop|dev|construct|make|ship)\w*/i },
];

/** A pip's role, from its job / preset / name. Anything unstated is a builder. */
export function classify(pip: Pip, presets: PresetRef[] = []): Role {
  const want = (pip.job ?? '').trim().toLowerCase();
  const preset = presets.find((p) => p.key.toLowerCase() === want || p.label.toLowerCase() === want);
  const text = `${pip.job ?? ''} ${preset?.label ?? ''} ${preset?.prompt ?? ''} ${pip.name ?? ''}`;
  for (const { role, re } of ROLE_PATTERNS) if (re.test(text)) return role;
  return 'builder';
}

export interface Deputy {
  role: Role;
  pip: Pip;
  /** Why this pip was picked for this role — shown as ghost reasoning. */
  reason: string;
}

export interface Team {
  deputies: Deputy[];
  builder?: Pip;
  tester?: Pip;
  scout?: Pip;
  planner?: Pip;
}

/** Staff the run: one pip per role (the first that claims it). */
export function depute(pips: Pip[], presets: PresetRef[] = []): Team {
  const byRole = new Map<Role, Pip>();
  for (const pip of pips) {
    const role = classify(pip, presets);
    if (!byRole.has(role)) byRole.set(role, pip);
  }
  return {
    deputies: [...byRole.entries()].map(([role, pip]) => ({ role, pip, reason: reasonFor(pip, role) })),
    builder: byRole.get('builder'),
    tester: byRole.get('tester'),
    scout: byRole.get('scout'),
    planner: byRole.get('planner'),
  };
}

function reasonFor(pip: Pip, role: Role): string {
  const job = (pip.job ?? '').trim();
  return job ? `job “${job}” reads as ${role}` : `no job set — defaults to ${role}`;
}

/** "Scout → builder, Forge → tester" — for actions, events and the console. */
export function roster(team: Team): string {
  return team.deputies.map((d) => `${d.pip.name} → ${d.role}`).join(', ');
}
