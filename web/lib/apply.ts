import type { Team } from "./jobs";

export type ApplyTeam = Team["id"];

export type ApplyQuestion = {
  id: string;
  prompt: string;
  kind: "text" | "email" | "long" | "choice";
  placeholder?: string;
  options?: { label: string; desc: string }[];
};

export const QUALIFICATIONS: string[] = [
  "You are in high school, freshman year or above.",
  "You can give at least six hours a week for twelve weeks.",
  "You have a laptop and a reliable internet connection.",
  "You can work remotely and reply on weekdays.",
  "You can read a brief and follow written steps without close supervision.",
  "You can show one piece of work you are proud of, from school or outside it.",
  "You are willing to learn the tools the team uses.",
  "You keep the work you do for ptype private.",
  "You ask for help when a task is unclear instead of guessing.",
  "You understand that the role is unpaid and can be taken for school credit where your school allows it.",
];

export const SKILLS: Record<ApplyTeam, string[]> = {
  technical: [
    "One programming language, or clear evidence you are learning one.",
    "A terminal and Git, or the willingness to learn both.",
    "Reading an error message and narrowing the cause.",
    "Writing short notes on what you changed and why.",
    "Working in small steps you can test.",
  ],
  research: [
    "Reading an article or paper and summarising its argument.",
    "Turning a vague question into something you can measure.",
    "Careful notes and sources you can point back to.",
    "Basic spreadsheet or data work.",
    "Writing plainly about what you found, and what you did not.",
  ],
  design: [
    "Two or three pieces you can show, from school or personal work.",
    "Comfort with one design tool, such as Figma or Canva.",
    "Naming what is confusing on a screen, not just that it is.",
    "Type, spacing and layout basics.",
    "Taking feedback and revising without taking it personally.",
  ],
  financial: [
    "Building a simple budget or model in a spreadsheet.",
    "Formulas, percentages and unit economics.",
    "Reading a pricing page and spotting what is unclear.",
    "Writing a short memo with a recommendation.",
    "Care with numbers and where they came from.",
  ],
};

export const PROCESS: { title: string; body: string }[] = [
  {
    title: "You send the form",
    body: "It goes to Rohan, Aarnav and Adamya. Keep the email you get back.",
  },
  {
    title: "We read it",
    body: "Every application is read within five working days.",
  },
  {
    title: "A short call",
    body: "If we want to talk, we email you two time windows for a 20 minute call.",
  },
  {
    title: "A short task",
    body: "Shortlisted applicants get three to five hours of work, the same kind the role does.",
  },
  {
    title: "You send it back",
    body: "You have a week. We do not use the task in the product.",
  },
  {
    title: "A second conversation",
    body: "You meet the person who would lead the team you are joining.",
  },
  {
    title: "A decision",
    body: "Within two weeks of the task, we email you either way.",
  },
  {
    title: "If yes",
    body: "We send the school credit paperwork and start with one small project.",
  },
  {
    title: "If no",
    body: "We tell you why, and you can apply again next term.",
  },
];

const BASE: ApplyQuestion[] = [
  {
    id: "q1",
    prompt: "This role is unpaid. Do you understand that?",
    kind: "choice",
    options: [
      {
        label: "Yes, and I can take it for school credit",
        desc: "My school offers credit and I can use this role for it.",
      },
      {
        label: "Yes, but I cannot take it for credit",
        desc: "I understand there is no pay and no credit.",
      },
      {
        label: "I have questions",
        desc: "I want to ask before I carry on.",
      },
    ],
  },
  {
    id: "q2",
    prompt: "What is your full name?",
    kind: "text",
    placeholder: "First and last name",
  },
  {
    id: "q3",
    prompt: "What is your email?",
    kind: "email",
    placeholder: "you@school.edu",
  },
  {
    id: "q4",
    prompt: "Which school do you go to, and what year are you in?",
    kind: "text",
    placeholder: "Lincoln High, sophomore",
  },
  {
    id: "q5",
    prompt: "How many hours a week can you give?",
    kind: "choice",
    options: [
      { label: "4 to 6", desc: "The minimum we ask for." },
      { label: "6 to 10", desc: "A steady pace." },
      { label: "10 to 15", desc: "A serious commitment." },
      { label: "15 or more", desc: "Most of your free time." },
    ],
  },
  {
    id: "q6",
    prompt: "When can you start?",
    kind: "choice",
    options: [
      { label: "This week", desc: "I am ready now." },
      { label: "In two weeks", desc: "I need a little time." },
      { label: "Next month", desc: "I have something to finish first." },
      { label: "In two months", desc: "After the school term ends." },
    ],
  },
  {
    id: "q7",
    prompt: "Why this role?",
    kind: "long",
    placeholder: "Two or three sentences.",
  },
  {
    id: "q8",
    prompt: "Link one piece of work you are proud of.",
    kind: "text",
    placeholder: "A doc, repo, image or video. A link is fine.",
  },
];

const TEAM_QUESTIONS: Record<ApplyTeam, ApplyQuestion[]> = {
  technical: [
    {
      id: "q9",
      prompt: "Which of these have you used?",
      kind: "choice",
      options: [
        { label: "Git and a terminal", desc: "I use both already." },
        { label: "One of the two", desc: "I know one and can learn the other." },
        { label: "Neither, but I will learn", desc: "I have not used them yet." },
      ],
    },
    {
      id: "q10",
      prompt: "A test passes on your machine and fails on someone else's. What do you check first?",
      kind: "long",
      placeholder: "A few sentences on how you would narrow it down.",
    },
  ],
  research: [
    {
      id: "q9",
      prompt: "Have you done a research project or a science fair?",
      kind: "choice",
      options: [
        { label: "Yes, more than one", desc: "I have run a project end to end." },
        { label: "Once", desc: "I have done one." },
        { label: "Not yet", desc: "I have not, and I want to start." },
      ],
    },
    {
      id: "q10",
      prompt: "Two sources disagree. What do you do next?",
      kind: "long",
      placeholder: "A few sentences on how you would settle it.",
    },
  ],
  design: [
    {
      id: "q9",
      prompt: "Which tools do you use?",
      kind: "choice",
      options: [
        { label: "Figma", desc: "I use it regularly." },
        { label: "Canva or another tool", desc: "I use something else." },
        { label: "Paper and pencil", desc: "I mostly sketch." },
      ],
    },
    {
      id: "q10",
      prompt: "Open an app you use every day. Name one thing you would change and why.",
      kind: "long",
      placeholder: "Name the app, the thing, and the reason.",
    },
  ],
  financial: [
    {
      id: "q9",
      prompt: "What spreadsheet work have you done?",
      kind: "choice",
      options: [
        { label: "A budget or model with formulas", desc: "I have built one." },
        { label: "Simple tables", desc: "I can make a table and add things up." },
        { label: "None yet", desc: "I have not used a spreadsheet much." },
      ],
    },
    {
      id: "q10",
      prompt: "You have $50 for a small project. What are the first three lines of your budget?",
      kind: "long",
      placeholder: "Three lines, and what each one is for.",
    },
  ],
};

export function questionsFor(team: ApplyTeam): ApplyQuestion[] {
  return [...BASE, ...TEAM_QUESTIONS[team]];
}
