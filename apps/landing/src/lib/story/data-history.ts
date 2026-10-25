import type { ChatEntry } from "$lib/components/replica/types";
import type { PersonId, StoryMessage, StoryPhase } from "./types";
import { dayEntry, messageEntry } from "$lib/components/replica/chat/entries";
import { DATA_MESSAGES, DAY_LABELS } from "./fixtures";
import { reactionDisplays } from "./hero-history";

const text = (value: string) => ({ kind: "text", text: value }) as const;
const mention = (label: string) => ({ kind: "mention", label }) as const;
const person = (id: PersonId) => ({ kind: "person", person: id }) as const;

export const DATA_HISTORY_MESSAGES = {
  weeklyActives: {
    id: "d-weekly-actives",
    circle: "data",
    author: person("sam"),
    time: "9:12 AM",
    body: [text("weekly numbers are in: 1,284 active workspaces, +6% on last week 📈")],
    conversation: "weeklyActives",
    reactions: [{ emoji: "🎉", people: ["maya", "priya"] }],
  },
  sourcesAsk: {
    id: "d-sources-ask",
    circle: "data",
    author: person("priya"),
    time: "9:20 AM",
    body: [
      mention("@Sam"),
      text(
        " could you split september signups by source? trying to figure out if the podcast ads do literally anything",
      ),
    ],
    conversation: "signupSources",
  },
  sourcesOnIt: {
    id: "d-sources-on-it",
    circle: "data",
    author: person("sam"),
    time: "9:41 AM",
    body: [text("yep, tmrw latest")],
    conversation: "signupSources",
  },
  eventNames: {
    id: "d-event-names",
    circle: "data",
    author: person("leo"),
    time: "2:30 PM",
    body: [
      text(
        "gonna call the new board events board_created and board_viewed unless someone hates that",
      ),
    ],
    conversation: "trackingPlan",
  },
  eventNamesAdded: {
    id: "d-event-names-added",
    circle: "data",
    author: person("sam"),
    time: "2:33 PM",
    body: [text("fine by me, adding them to the tracking plan")],
    conversation: "trackingPlan",
  },
  sources: {
    id: "d-sources",
    circle: "data",
    author: person("sam"),
    time: "10:40 AM",
    body: [text("september signups by source: organic search 62%, podcast 2% 💀")],
    conversation: "signupSources",
  },
  pausePodcast: {
    id: "d-pause-podcast",
    circle: "data",
    author: person("priya"),
    time: "10:52 AM",
    body: [text("ok yeah, pausing the podcast after this month")],
    conversation: "signupSources",
    reactions: [{ emoji: "👍", people: ["sam"] }],
  },
  selfServe: {
    id: "d-self-serve",
    circle: "data",
    author: person("priya"),
    time: "4:20 PM",
    body: [text("is this every workspace or just self-serve?")],
    conversation: "dropOff",
    replyTo: DATA_MESSAGES.funnel.id,
  },
  dashboardSlow: {
    id: "d-dashboard-slow",
    circle: "data",
    author: person("sam"),
    time: "11:08 AM",
    body: [
      text("activation dashboard keeps timing out, moving the heavy queries to a nightly job"),
    ],
    conversation: "dashboardSlow",
  },
  dashboardThanks: {
    id: "d-dashboard-thanks",
    circle: "data",
    author: person("leo"),
    time: "11:10 AM",
    body: [text("thank you 🙏 it takes like a full minute to load rn")],
    conversation: "dashboardSlow",
  },
  trialLength: {
    id: "d-trial-length",
    circle: "data",
    author: person("priya"),
    time: "3:05 PM",
    body: [mention("@Sam"), text(" do 30 day trials actually convert better than 14?")],
    conversation: "trialLength",
  },
  trialSplit: {
    id: "d-trial-split",
    circle: "data",
    author: person("sam"),
    time: "3:41 PM",
    body: [text("a little. 18% vs 15%, agencies really like the extra time")],
    conversation: "trialLength",
    attachment: "trials",
  },
} satisfies Record<string, StoryMessage>;

const READY = { ready: true } as const;

const M = DATA_HISTORY_MESSAGES;

const row = (message: StoryMessage, phase: StoryPhase) =>
  messageEntry({
    message,
    display: {
      tag: { progress: 1, phase },
      reactions: reactionDisplays(message.reactions),
      attachment: message.attachment ? READY : null,
    },
  });

const MONDAY: readonly ChatEntry[] = [
  dayEntry({ id: "day-data-monday", label: DAY_LABELS.monday }),
  row(M.weeklyActives, "done"),
  row(M.sourcesAsk, "done"),
  row(M.sourcesOnIt, "done"),
  row(M.eventNames, "decided"),
  row(M.eventNamesAdded, "decided"),
];

const TUESDAY = dayEntry({ id: "day-data-tuesday", label: DAY_LABELS.tuesday });

const TUESDAY_MORNING: readonly ChatEntry[] = [
  row(M.sources, "done"),
  row(M.pausePodcast, "done"),
  row(M.dashboardSlow, "doing"),
  row(M.dashboardThanks, "doing"),
];

const YESTERDAY: readonly ChatEntry[] = [
  dayEntry({ id: "day-data-yesterday", label: DAY_LABELS.yesterday }),
  row(M.trialLength, "discussing"),
  row(M.trialSplit, "discussing"),
];

export const dataHistory = (flash: number) => {
  const dropOff = [
    messageEntry({
      message: DATA_MESSAGES.funnel,
      display: { tag: { progress: 1, phase: "discussing" }, attachment: READY, flash },
    }),
    row(M.selfServe, "discussing"),
  ];

  return {
    full: [...MONDAY, TUESDAY, ...TUESDAY_MORNING, ...dropOff, ...YESTERDAY],
    recent: [TUESDAY, row(M.dashboardThanks, "doing"), ...dropOff],
  };
};
