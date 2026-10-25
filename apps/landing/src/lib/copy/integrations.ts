import type { CopySegment } from "./types";
import { BENTO_CONNECT_CARD, BENTO_SLACK_CARD } from "./home";

export const INTEGRATIONS_COPY = {
  title: "Integrations - Reintersect",
  description:
    "Bring your Slack or Discord history, sync GitHub, Linear, and Granola, give Claude Code and Codex your team's context, and connect 1,500+ other apps.",
  shareImageAlt:
    "“Bring everything with you.” above the Slack, Discord, GitHub, Linear, Granola, Claude, and Codex marks, beside a Reintersect chat where Maya asks Reintersect to cut the onboarding checklist to three steps, a Claude Code run finishes, and the agent posts the GitHub pull request.",
  heading: "Bring everything with you.",
  line: (count: string) =>
    `Bring your Slack history and keep talking to partners on Slack or Discord. GitHub, Linear, and Granola stay in sync, and agents can work in more than ${count} other apps.`,
  builtInHeading: "Built in.",
  builtInLine:
    "GitHub, Linear, and Granola sync into the context graph in real-time, so Reintersect always has up-to-date information to bring you in the exact moment you need it.",
  builtIn: [
    {
      id: "github",
      name: "GitHub",
      body: "Pull requests and issues show up live in conversations, and the conversation's status follows them. Agents can open pull requests for you.",
    },
    {
      id: "linear",
      name: "Linear",
      body: "Issues show up live in conversations, and when one moves, its conversation moves with it. Agents can file and update issues for you.",
    },
    {
      id: "granola",
      name: "Granola",
      body: "Your meeting notes go into the context graph, so Reintersect can answer from what was said on the call.",
    },
    {
      id: "mcp",
      name: "MCP servers",
      body: "Add any MCP server by its URL, and agents use its tools next to everything else.",
    },
    {
      id: "coding",
      name: "Coding agents",
      body: "Claude Code, Codex, Cursor, and OpenCode start every session with what your team already knows, like a fix a teammate found 15 minutes ago.",
    },
    {
      id: "webhooks",
      name: "Webhooks",
      body: "Point any webhook at a circle, whether it sends Reintersect, Slack, Discord, or GitHub payloads. Related events group together and stay out of the way until someone replies. All of it still goes into the context graph.",
    },
  ],
  historyHeading: "Coming from Slack or Discord.",
  historyLine: "Switch without starting over or leaving anyone behind.",
  history: [
    { id: "import", name: BENTO_SLACK_CARD.title, body: BENTO_SLACK_CARD.body },
    { id: "connect", name: BENTO_CONNECT_CARD.title, body: BENTO_CONNECT_CARD.body },
  ],
  catalogHeading: (count: string) => `And ${count} more.`,
  catalogLine:
    "Connect any app and agents will use it to research things, get you the right answers, or get things done.",
  searchLabel: "Search tools",
  searchPlaceholder: (count: string) => `Search ${count} tools…`,
  categoryLabel: "Category",
  allCategories: "All categories",
  groups: {
    communication: "Communication",
    developer: "Developer tools",
    ai: "AI",
    productivity: "Productivity",
    projects: "Projects",
    sales: "Sales and CRM",
    marketing: "Marketing",
    support: "Support",
    data: "Data and analytics",
    finance: "Finance and commerce",
    design: "Design and media",
    people: "People and learning",
    other: "Other",
  },
  builtInBadge: "Built in",
  results: (count: number) => (count === 1 ? "1 tool" : `${count.toLocaleString("en-US")} tools`),
  showMore: "Show more",
  empty: (query: string): readonly CopySegment[] => [
    `Nothing matches “${query}”. You can `,
    { text: "add it as an MCP server", target: "developers" },
    ".",
  ],
  buildHeading: "Build your own.",
  build:
    "Ask Reintersect to build what's missing, or build it yourself with the SDK: blocks, slash commands, and message actions. Reintersect hosts it either way. It's in developer preview.",
  buildCommand: "npm create reintersect@latest",
  copyCommand: "Copy the command",
  commandCopied: "Copied",
  docsLink: "developers.reintersect.com",
} as const;

export type BuiltInIntegrationId = (typeof INTEGRATIONS_COPY.builtIn)[number]["id"];

export type HistoryFeatureId = (typeof INTEGRATIONS_COPY.history)[number]["id"];

export type IntegrationGroupId = keyof typeof INTEGRATIONS_COPY.groups;
