import type { StoryPhase } from "$lib/story/types";

export const CHROME = {
  home: "Home",
  activity: "Activity",
  settings: "Settings",
  circles: "Circles",
  external: "External",
  agents: "Agents",
  newAgent: "New Agent",
  people: "People",
  reintersect: "Reintersect",
  agent: "Agent",
  jumpToMessage: "Jump to message",
  waitingOnYou: "Waiting on you",
  justNow: "just now",
  lens: {
    chat: "Chat",
    conversations: "Conversations",
    board: "Board",
    table: "Table",
  },
} as const;

export const PHASE_LABELS: Record<StoryPhase, string> = {
  discussing: "Discussing",
  waiting: "Waiting",
  agreed: "Agreed",
  decided: "Decided",
  doing: "Doing",
  done: "Done",
  quiet: "Quiet",
};

export const waitingOnLabel = (name: string) => `Waiting on ${name}`;

export const thisWeekLabel = (count: number) =>
  count === 1 ? `${count} thing this week` : `${count} things this week`;

export const waitingOnYouCountLabel = (count: number) => `${count} waiting on you`;

export const newCountLabel = (count: number) => `${count} new`;

export const composerPlaceholder = (circleName: string) => `Message ${circleName}`;
