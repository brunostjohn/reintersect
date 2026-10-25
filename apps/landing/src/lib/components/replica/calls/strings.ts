import type { StoryCallRecap } from "$lib/story/types";

export const CALL_COPY = {
  you: "You",
  leave: "Leave",
  tabs: { chat: "Chat", context: "Context", people: "People" },
  thisCall: "This call",
  related: "Related",
  agreed: "Agreed",
  anyone: "Anyone",
  doIt: "Do it",
  asked: (name: string) => `${name} asked`,
  onIt: (name: string) => `${name}'s agent is on it`,
  emptyTitle: "Nothing to bring in yet.",
  emptyDescription:
    "What's settled, what the people here still owe, and your last call on this conversation show up here once memory has them.",
  live: "Live now",
  join: "Join",
} as const;

export const peopleCountLabel = (count: number) =>
  count === 1 ? `${count} person` : `${count} people`;

export const endedAfterLabel = (minutes: number) =>
  minutes === 1 ? `Ended after ${minutes} minute` : `Ended after ${minutes} minutes`;

const nextStepsLabel = (count: number) =>
  count === 1 ? `${count} next step` : `${count} next steps`;

const openQuestionsLabel = (count: number) =>
  count === 1 ? `${count} open question` : `${count} open questions`;

export const recapCountsLabel = ({ agreed, nextSteps, openQuestions }: StoryCallRecap) =>
  [
    agreed > 0 ? `${agreed} agreed` : null,
    nextSteps > 0 ? nextStepsLabel(nextSteps) : null,
    openQuestions > 0 ? openQuestionsLabel(openQuestions) : null,
  ]
    .filter((label) => label !== null)
    .join(" · ");
