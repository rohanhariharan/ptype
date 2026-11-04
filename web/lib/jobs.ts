export type Role = {
  title: string;
  body: string;
  meta: string;
};

export type Team = {
  id: "research" | "technical" | "design" | "financial";
  name: string;
  note: string;
  roles: Role[];
};

export const TEAMS: Team[] = [
  {
    id: "research",
    name: "Research",
    note: "Evaluation, memory and tool use.",
    roles: [
      {
        title: "Applied research lead",
        body: "Set the questions and run evaluations for the agent, memory and tool use.",
        meta: "Remote, full time",
      },
      {
        title: "Research engineer",
        body: "Build eval harnesses, datasets and write-ups.",
        meta: "Remote, full time",
      },
    ],
  },
  {
    id: "technical",
    name: "Technical",
    note: "The engine, the app and the release.",
    roles: [
      {
        title: "Founding engineer",
        body: "Own the engine and the app, from the agent loop to the installer.",
        meta: "Remote, full time",
      },
      {
        title: "Desktop engineer",
        body: "Build the Motif window, panes and local runtime in Tauri and React.",
        meta: "Remote, full time",
      },
      {
        title: "Engine engineer",
        body: "Work on runs, tools, Tachyon and MCP.",
        meta: "Remote, full time",
      },
      {
        title: "ML engineer",
        body: "Add local models, presets and the inference path.",
        meta: "Remote, full time",
      },
      {
        title: "Release engineer",
        body: "Own builds, signing and the install matrix.",
        meta: "Remote, full time",
      },
    ],
  },
  {
    id: "design",
    name: "Design",
    note: "Product, brand and motion.",
    roles: [
      {
        title: "Design lead",
        body: "Set the product and brand direction, and keep the design system coherent.",
        meta: "Remote, full time",
      },
      {
        title: "Product designer",
        body: "Design the workbench, its flows and its states.",
        meta: "Remote, full time",
      },
      {
        title: "Brand and motion designer",
        body: "Design the site, the pixel art and the film.",
        meta: "Remote, full time",
      },
    ],
  },
  {
    id: "financial",
    name: "Financial",
    note: "Pricing, licensing and operations.",
    roles: [
      {
        title: "Finance and operations analyst",
        body: "Own pricing, licensing and reporting.",
        meta: "Remote, full time",
      },
    ],
  },
];

export const ROLE_COUNT = TEAMS.reduce((n, team) => n + team.roles.length, 0);
