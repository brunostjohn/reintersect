// i18n-ignore-file: Storybook fixture data, never rendered by the app

import type {
  CallAgenda,
  CallAgendaItem,
  CallDoIt,
  CallDoItState,
  CallEcho,
  CallMoment,
  CallTranscriptLine,
  DoItStart,
} from "$lib/components/calls/types";
import { ECHO_FIXTURES } from "$lib/components/calls/echo/echoFixtures";

export {
  ECHO_FIXTURES as STORY_ECHOES,
  ECHO_LIST as STORY_ECHO_LIST,
} from "$lib/components/calls/echo/echoFixtures";

const GRACE = { participantIdentity: "member:story-1", name: "Grace Hopper" };
const PRIYA = { participantIdentity: "guest:visitor", name: "Priya from Northwind" };
const ADA = { participantIdentity: "member:self", name: "Ada Lovelace" };
const ALAN = { participantIdentity: "member:story-2", name: "Alan Turing" };

const SAID = [
  [GRACE, "Can we start with the annual toggle?"],
  [ADA, "Yes, the annual price has to be visible before anyone clicks."],
  [ALAN, "I'd keep monthly as the default for the beta."],
  [GRACE, "Agreed, and the savings line goes under the toggle."],
  [ADA, "Priya, what does Northwind see today?"],
  [PRIYA, "Monthly only, and nobody's asked about annual yet."],
  [ALAN, "Then the invite email doesn't need to change."],
  [GRACE, "It does if the pricing page moves."],
  [ALAN, "Fair. Let's move them together."],
  [ADA, "Who owns the copy for the savings line?"],
  [GRACE, "I can draft it tonight."],
  [ADA, "Send it to Fabia before it goes out."],
  [GRACE, "Will do."],
  [ALAN, "Do we show the per-seat price or the total?"],
  [GRACE, "Per seat. Totals scare small teams."],
  [PRIYA, "Our procurement team wants the total, for what it's worth."],
  [ADA, "Then the total goes in the tooltip."],
  [PRIYA, "That works for us."],
  [ALAN, "Let's call the page done after that."],
  [GRACE, "I'll share the draft in the conversation"],
] as const;

const storyLines = (count: number): readonly CallTranscriptLine[] =>
  SAID.slice(SAID.length - count).map(([speaker, text], index) => {
    const final = count === 1 || index < count - 1;
    const startMs = 600_000 + index * 1000;

    return {
      id: `story-segment-${count}-${index}`,
      seq: final ? index : -1,
      ...speaker,
      startMs,
      endMs: startMs + 900,
      text,
      final,
    };
  });

export const STORY_LINES = {
  one: storyLines(1),
  five: storyLines(5),
  twenty: storyLines(20),
} as const;

const REQUEST = ECHO_FIXTURES.request;

const run = (state: CallDoItState): CallDoIt => ({
  echoId: REQUEST.id,
  memberId: "story-1",
  name: "Grace",
  conversationId: "conversation-story",
  task: REQUEST.text,
  state,
  summary:
    state === "done"
      ? "Q2 revenue closed at 412k, up 18% on Q1. Annual plans were 31% of new sales."
      : null,
  startedAt: Date.UTC(2026, 8, 27, 14, 31, 20),
  finishedAt: state === "running" ? null : Date.UTC(2026, 8, 27, 14, 33, 5),
});

export const STORY_DO_ITS: Readonly<Record<CallDoItState, CallDoIt>> = {
  running: run("running"),
  done: run("done"),
  failed: run("failed"),
};

export const STORY_LONG_REQUEST: CallEcho = {
  ...REQUEST,
  id: "echo-request-long",
  text: "Get the Q2 numbers from the finance dashboard and put them next to the board deck",
  sourceLabel: "Grace Hopper asked",
};

export const STORY_LONG_REQUEST_RUNNING: CallDoIt = {
  ...STORY_DO_ITS.running,
  echoId: STORY_LONG_REQUEST.id,
  task: STORY_LONG_REQUEST.text,
};

export type StoryDoItAnswer = DoItStart | "hang";

export const storyDoIt =
  (answer: StoryDoItAnswer) =>
  (_echo: CallEcho): Promise<DoItStart> =>
    answer === "hang" ? new Promise<DoItStart>(() => undefined) : Promise.resolve(answer);

const RECAP = "/circles/launch/conversation/post-story/call/call-previous/summary";

const item = (
  overrides: Partial<CallAgendaItem> & Pick<CallAgendaItem, "id" | "kind" | "text" | "sourceLabel">,
): CallAgendaItem => ({
  permalink: null,
  memberId: null,
  coveredAt: null,
  coveredQuote: null,
  coveredSeq: null,
  ...overrides,
});

const OPEN_ITEMS: readonly CallAgendaItem[] = [
  item({
    id: "question_call-previous_0",
    kind: "question",
    text: "Do we show the per-seat price or the total?",
    sourceLabel: "Last call · Sep 3",
    permalink: `${RECAP}?source=citation&segment=22`,
  }),
  item({
    id: "promise_mem-grace",
    kind: "promise",
    text: "Grace sends the savings line to Fabia",
    sourceLabel: "Grace promised",
    permalink: `${RECAP}?source=citation&segment=31`,
    memberId: "story-1",
  }),
  item({
    id: "point_decision-1_q2",
    kind: "point",
    text: "Whether the invite email moves with the pricing page",
    sourceLabel: "Open in the decision",
    permalink: "/circles/launch/conversation/post-story#decision",
  }),
];

const covered = (entry: CallAgendaItem, coveredQuote: string, minute: number): CallAgendaItem => ({
  ...entry,
  coveredAt: Date.UTC(2026, 8, 27, 14, minute),
  coveredQuote,
  coveredSeq: 40 + minute,
});

const COVER_QUOTES = [
  "Per seat, and the total goes in the tooltip.",
  "I sent Fabia the savings line this morning.",
  "The invite email moves with the pricing page, that's settled.",
];

const BUILT_AT = Date.UTC(2026, 8, 27, 14, 0);

export const STORY_AGENDA = {
  open: { builtAt: BUILT_AT, items: OPEN_ITEMS },
  oneCovered: {
    builtAt: BUILT_AT,
    items: OPEN_ITEMS.map((entry, index) =>
      index === 0 ? covered(entry, COVER_QUOTES[0] ?? "", 12) : entry,
    ),
  },
  allCovered: {
    builtAt: BUILT_AT,
    items: OPEN_ITEMS.map((entry, index) => covered(entry, COVER_QUOTES[index] ?? "", 10 + index)),
  },
} satisfies Readonly<Record<string, CallAgenda>>;

export const STORY_NOTE_MOMENT: CallMoment = {
  id: "moment-note",
  kind: "note",
  atMs: 612_000,
  seq: 18,
  participantIdentity: "member:story-1",
  name: "Grace Hopper",
  text: "Note for Fabia: the pricing page needs the new tiers.",
  mentionedMemberId: "member-fabia",
};
