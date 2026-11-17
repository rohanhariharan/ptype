/**
 * The autonomous policy, compiled.
 *
 * The six answers choose one fixed prompt for each point in the loop (continue,
 * error, question, complete, checkpoint, stuck), plus one system contract for
 * the agent and one writer prompt for the smaller model. Hard coded means these
 * strings are used as-is; the small-model path hands the same policy to the
 * writer instead. Nothing here calls a model.
 */

export interface AutonomyPolicy {
  scope: string;
  complete: string;
  errors: string;
  stuck: string;
  checkpoints: string;
  prompt: string;
}

type Question = {
  id: keyof AutonomyPolicy;
  label: string;
  hint: string;
  options: Array<{ id: string; label: string; desc: string }>;
};

export const POLICY_QUESTIONS: Question[] = [
  {
    id: "scope",
    label: "What may Pip start on its own?",
    hint: "The set of work the loop is allowed to pick from.",
    options: [
      {
        id: "project",
        label: "The open project",
        desc: "Any unfinished task in this project, in whatever order makes sense.",
      },
      {
        id: "next",
        label: "The next task only",
        desc: "Strictly the next unclosed task, one at a time, in order.",
      },
      {
        id: "approved",
        label: "Approved tasks only",
        desc: "Only tasks you have marked ready. Nothing else is picked up.",
      },
    ],
  },
  {
    id: "complete",
    label: "When is the project complete?",
    hint: "The stop condition. The loop keeps prompting until this is true.",
    options: [
      {
        id: "clean",
        label: "No errors and all tasks done",
        desc: "Every task closed and every check passing: build, tests, lint and types.",
      },
      {
        id: "tasks",
        label: "All tasks done",
        desc: "Every task closed, even if a check is still failing.",
      },
      {
        id: "product",
        label: "A working product",
        desc: "The project runs end to end. Pip may add tasks to get there.",
      },
    ],
  },
  {
    id: "errors",
    label: "What counts as an error?",
    hint: "The line a failed check has to cross before the loop reacts.",
    options: [
      {
        id: "any",
        label: "Any failed check",
        desc: "A failing build, test, linter or type check pauses the loop.",
      },
      {
        id: "build",
        label: "A failed build only",
        desc: "Tests and linters may fail while the loop keeps going.",
      },
      {
        id: "none",
        label: "Nothing automatic",
        desc: "Typecode decides whether a failure matters. Riskiest of the three.",
      },
    ],
  },
  {
    id: "stuck",
    label: "What should Pip do when it gets stuck?",
    hint: "Applied when the same step fails twice.",
    options: [
      {
        id: "ask",
        label: "Ask me and wait",
        desc: "Pauses and asks a question in the chat. Nothing moves until you answer.",
      },
      {
        id: "retry",
        label: "Try another approach",
        desc: "Replans once and retries, up to three attempts.",
      },
      {
        id: "stop",
        label: "Stop and report",
        desc: "Closes the run with what it learned. No retry.",
      },
    ],
  },
  {
    id: "checkpoints",
    label: "How often should it check in?",
    hint: "Where the loop pauses for you.",
    options: [
      {
        id: "task",
        label: "After every task",
        desc: "One checkpoint per task. Slowest, with the most control.",
      },
      {
        id: "milestone",
        label: "At project milestones",
        desc: "Pauses when a group of tasks is finished.",
      },
      {
        id: "stuck",
        label: "Only when stuck",
        desc: "No routine checkpoints. Run until completion or a block.",
      },
    ],
  },
  {
    id: "prompt",
    label: "Who writes the next prompt?",
    hint: "The self-prompt side of the loop.",
    options: [
      {
        id: "fixed",
        label: "A fixed prompt",
        desc: "A built-in next-step prompt, the same shape every time.",
      },
      {
        id: "small",
        label: "A smaller model",
        desc: "A smaller agent reads the state and writes the next prompt.",
      },
      {
        id: "none",
        label: "No self prompting",
        desc: "Stop after each turn. The loop never writes its own prompt.",
      },
    ],
  },
];

export type ScenarioId = "continue" | "error" | "question" | "complete" | "checkpoint" | "stuck";

export interface ScenarioPrompt {
  id: ScenarioId;
  title: string;
  when: string;
  prompt: string;
}

export interface CompiledPolicy {
  summary: Array<{ label: string; value: string }>;
  system: string;
  scenarios: ScenarioPrompt[];
  writer: string;
}

function option(id: keyof AutonomyPolicy, value: string) {
  const q = POLICY_QUESTIONS.find((x) => x.id === id);
  return q?.options.find((o) => o.id === value) ?? q?.options[0];
}

function pair(id: keyof AutonomyPolicy, value: string): { label: string; desc: string } {
  const o = option(id, value);
  return { label: o?.label ?? "", desc: o?.desc ?? "" };
}

export function compilePolicy(policy: AutonomyPolicy): CompiledPolicy {
  const scope = pair("scope", policy.scope);
  const complete = pair("complete", policy.complete);
  const errors = pair("errors", policy.errors);
  const stuck = pair("stuck", policy.stuck);
  const checkpoints = pair("checkpoints", policy.checkpoints);
  const writer = pair("prompt", policy.prompt);

  const system = [
    "You are running under an autonomous policy. Follow it in this turn and every following turn.",
    `Work you may start: ${scope.label}. ${scope.desc}`,
    `Complete when: ${complete.label}. ${complete.desc}`,
    `Errors: ${errors.label}. ${errors.desc}`,
    `When stuck: ${stuck.label}. ${stuck.desc}`,
    `Checkpoints: ${checkpoints.label}. ${checkpoints.desc}`,
    `Next prompt: ${writer.label}. ${writer.desc}`,
    "Do not stop before the stop condition unless a checkpoint says to pause or you need a decision from the user.",
    'When the stop condition is met, end your reply with exactly [autonomy]{"done":true}[/autonomy] and then stop.',
    "Never guess. Ask instead.",
  ].join("\n");

  const scenarios: ScenarioPrompt[] = [
    {
      id: "continue",
      title: "Continue",
      when: "The last turn finished and the project is not complete.",
      prompt:
        `Continue the work. You may pick from ${scope.label.toLowerCase()}: ${scope.desc} ` +
        `Keep going until the project is complete: ${complete.label.toLowerCase()}. ${complete.desc} ` +
        "Do not ask for permission at each step; pause only at a checkpoint or when you need a decision.",
    },
    {
      id: "error",
      title: "Error",
      when: "A check or a tool call failed.",
      prompt:
        `A check failed. Treat this as an error: ${errors.label.toLowerCase()}. ${errors.desc} ` +
        "Fix the failure before starting anything else, and do not report the task as done while it is unresolved.",
    },
    {
      id: "question",
      title: "Question",
      when: "Only the user can supply the answer.",
      prompt:
        "You need information only the user has. Ask exactly one question with ask_user, then stop this turn. " +
        "Do not invent an answer and do not continue on a guess.",
    },
    {
      id: "complete",
      title: "Complete",
      when: "Checking the stop condition.",
      prompt:
        `Check the stop condition. The project is complete when ${complete.label.toLowerCase()}. ${complete.desc} ` +
        'If that is true, say the project is complete and end with exactly [autonomy]{"done":true}[/autonomy]. ' +
        "If not, name the next task and keep going.",
    },
    {
      id: "checkpoint",
      title: "Checkpoint",
      when: `${checkpoints.label}.`,
      prompt:
        `Checkpoint, ${checkpoints.label.toLowerCase()}. ${checkpoints.desc} ` +
        "Pause now, summarise what changed and what is next in one short paragraph, and wait for the user.",
    },
    {
      id: "stuck",
      title: "Stuck",
      when: "The same step failed twice.",
      prompt:
        `The same step has failed twice. ${stuck.label}: ${stuck.desc} ` +
        "Do not repeat the exact same attempt again.",
    },
  ];

  const writerPrompt =
    "You write the next prompt for a coding agent. The agent works under this policy:\n" +
    `- May start: ${scope.label}. ${scope.desc}\n` +
    `- Complete when: ${complete.label}. ${complete.desc}\n` +
    `- Errors: ${errors.label}. ${errors.desc}\n` +
    `- When stuck: ${stuck.label}. ${stuck.desc}\n` +
    `- Checkpoints: ${checkpoints.label}. ${checkpoints.desc}\n` +
    "Read the project state and the last turn, then write one short prompt that moves the project toward the stop condition. " +
    "No preamble, no explanation, no markdown. If the stop condition is already met, reply exactly: PROJECT COMPLETE.";

  return {
    summary: [
      { label: "Start", value: scope.label },
      { label: "Complete", value: complete.label },
      { label: "Errors", value: errors.label },
      { label: "Stuck", value: stuck.label },
      { label: "Checkpoints", value: checkpoints.label },
      { label: "Next prompt", value: writer.label },
    ],
    system,
    scenarios,
    writer: writerPrompt,
  };
}

/** Remove the completion marker before the reply is shown. */
export function stripAutonomy(text: string): string {
  return text.replace(/\[autonomy\][\s\S]*?\[\/autonomy\]/gi, "").trimEnd();
}

/** The model ended the run with the policy's completion marker. */
export function policyComplete(text: string): boolean {
  return /\[autonomy\][\s\S]*?"done"\s*:\s*true/i.test(text);
}
