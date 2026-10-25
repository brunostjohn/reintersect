import type { ChatEntry, ComposerDisplay, RunDisplay } from "$lib/components/replica/types";
import type { StoryMessage, StoryPhase } from "$lib/story/types";
import type { AgentPhase, ChatHistory, DecisionPhase } from "./types";
import { composerPlaceholder } from "$lib/components/replica/base/chrome";
import { dayEntry, messageEntry } from "$lib/components/replica/chat/entries";
import { circleById, DAY_LABELS, PEOPLE, PRODUCT_MESSAGES } from "$lib/story/fixtures";
import { HERO_HISTORY } from "$lib/story/hero-history";

interface TaggedEntryOptions {
  message: StoryMessage;
  phase: StoryPhase;
  grouped?: boolean;
}

export const PRODUCT_COMPOSER: ComposerDisplay = {
  placeholder: composerPlaceholder(circleById("product").name),
  text: "",
  sendPress: 0,
};

export const PANE_PEOPLE = [PEOPLE.maya, PEOPLE.leo, PEOPLE.sam];

export const RUN_SETTLED: RunDisplay = {
  status: "done",
  elapsed: "",
  beam: 0,
  age: "6 minutes ago",
};

export const TODAY_ENTRY = dayEntry({ id: "day-today", label: DAY_LABELS.today });

export const taggedEntry = ({ message, phase, grouped = false }: TaggedEntryOptions) =>
  messageEntry({ message, display: { grouped, tag: { progress: 1, phase } } });

const yesterdayEntries = (phase: StoryPhase): readonly ChatEntry[] => [
  dayEntry({ id: "day-yesterday", label: DAY_LABELS.yesterday }),
  taggedEntry({ message: PRODUCT_MESSAGES.watched, phase }),
  messageEntry({ message: PRODUCT_MESSAGES.sevenSteps, display: { grouped: true } }),
  taggedEntry({ message: PRODUCT_MESSAGES.intercomTimeout, phase: "discussing" }),
  taggedEntry({ message: PRODUCT_MESSAGES.alertsBringBack, phase }),
  messageEntry({
    message: PRODUCT_MESSAGES.lunch,
    display: {
      grouped: true,
      reactions: [{ emoji: "🙋", count: 2, progress: 1, reacted: true }],
    },
  }),
  taggedEntry({ message: PRODUCT_MESSAGES.smallerPages, phase: "discussing" }),
  messageEntry({
    message: PRODUCT_MESSAGES.whichSteps,
    display: {
      tag: { progress: 1, phase },
      hint: { progress: 1, highlight: 0 },
      reactions: [{ emoji: "👀", count: 1, progress: 1 }],
    },
  }),
  taggedEntry({ message: PRODUCT_MESSAGES.stillCurrent, phase, grouped: true }),
];

const decisionHistory = (phase: StoryPhase): ChatHistory => {
  const yesterday = yesterdayEntries(phase);
  const today = [TODAY_ENTRY, taggedEntry({ message: PRODUCT_MESSAGES.pulledTuesday, phase })];

  return {
    full: [...HERO_HISTORY, ...yesterday, ...today],
    recent: [...yesterday.slice(-5), ...today],
  };
};

const agentHistory = (phase: StoryPhase): ChatHistory => {
  const base = decisionHistory(phase);
  const agreed = [
    taggedEntry({ message: PRODUCT_MESSAGES.thenThree, phase }),
    taggedEntry({ message: PRODUCT_MESSAGES.worksForMe, phase }),
  ];

  return { full: [...base.full, ...agreed], recent: [...base.recent.slice(-5), ...agreed] };
};

const handedOff: readonly ChatEntry[] = [
  taggedEntry({ message: PRODUCT_MESSAGES.thenThree, phase: "done" }),
  taggedEntry({ message: PRODUCT_MESSAGES.worksForMe, phase: "done" }),
  taggedEntry({ message: PRODUCT_MESSAGES.cutIt, phase: "done" }),
  messageEntry({
    message: PRODUCT_MESSAGES.onIt,
    display: { tag: { progress: 1, phase: "done" }, run: RUN_SETTLED },
  }),
  messageEntry({
    message: PRODUCT_MESSAGES.done,
    display: { tag: { progress: 1, phase: "done" }, pullRequest: { progress: 1 } },
  }),
];

export const DECISION_HISTORY: Record<DecisionPhase, ChatHistory> = {
  discussing: decisionHistory("discussing"),
  agreed: decisionHistory("agreed"),
  decided: decisionHistory("decided"),
};

export const AGENT_HISTORY: Record<AgentPhase, ChatHistory> = {
  decided: agentHistory("decided"),
  doing: agentHistory("doing"),
  done: agentHistory("done"),
};

export const REMEMBERS_HISTORY: ChatHistory = {
  full: handedOff,
  recent: handedOff.slice(-3),
};
