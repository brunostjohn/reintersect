// i18n-ignore-file: story fixture content standing in for chat messages
import type { DmPromisesResult } from "@reintersect/zero";
import type { StoryZeroView } from "$lib/components/agents/storyZero";
import type { ChatMessageRow } from "$lib/components/circleChat/types";
import type { DmExtrasStory } from "$lib/components/dms/dmExtrasStoryFixtures";
import type { DmStoryMessage, DmStoryPerson } from "$lib/components/dms/dmStoryFixtures";
import type { FixturePerson } from "$lib/story/chatPlayground/chatRowFixtures";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { Array, Duration, Option, Order, Schema } from "effect";
import { COMPLETE } from "$lib/components/agents/storyZero";
import {
  at,
  message,
  STORY_LABELS,
  STORY_PEOPLE,
} from "$lib/components/circleChat/chat/chatStoryFixtures";
import {
  CIRCLE_REDATE_MESSAGE_ID,
  CIRCLE_STORY_KAI,
  circleStoryPromise,
  DM_EXTRAS_LINES,
  DM_EXTRAS_PLAIN,
  DM_EXTRAS_THREAD,
  DM_STORY_PROMISES,
  dmStoryMember,
  dmStoryPromise,
  withReopenedStoryPromises,
} from "$lib/components/dms/dmExtrasStoryFixtures";
import {
  DM_STORY_NOW,
  DM_STORY_PARTNER,
  DM_STORY_VIEWER,
  dmStoryMessage,
} from "$lib/components/dms/dmStoryFixtures";
import { citedRow } from "$lib/story/chatPlayground/chatRowFixtures";

type PromiseRow = DmPromisesResult[number];

export type PromiseRecheckScenario = "done" | "removed" | "removedWithoutLine" | "moved";

export type CircleRecheckScenario = "done" | "removed" | "moved" | "bystander";

const MINUTE = Duration.toMillis(Duration.minutes(1));

const HOUR = Duration.toMillis(Duration.hours(1));

const DAY = Duration.toMillis(Duration.days(1));

const VIEWER = dmStoryMember(DM_STORY_VIEWER);

const PARTNER = dmStoryMember(DM_STORY_PARTNER);

const ago = (ms: number) => DM_STORY_NOW - ms;

interface CitedLine {
  readonly source: "dm" | "circleChat";
  readonly messageId: string;
}

interface ClosedOptions {
  readonly status: "done" | "dropped";
  readonly at: number;
  readonly evidence?: CitedLine;
  readonly kind?: PromiseRow["closedKind"];
}

export const storyPromiseClosedByReintersect = (
  row: PromiseRow,
  { status, at: closedAt, evidence, kind = null }: ClosedOptions,
): PromiseRow => ({
  ...row,
  status,
  statusChangedAt: closedAt,
  statusChangedById: CIRCLE_AGENT_ACTOR_ID,
  closedEvidenceSource: evidence?.source ?? null,
  closedEvidenceMessageId: evidence?.messageId ?? null,
  closedKind: kind,
  updatedAt: closedAt,
});

const SENT = dmStoryMessage({
  id: "dm-x-sent",
  from: DM_STORY_PARTNER,
  at: ago(40 * MINUTE),
  text: "Signed contract is in your inbox, both copies.",
});

const MINIBUS = dmStoryMessage({
  id: "dm-x-minibus",
  from: DM_STORY_VIEWER,
  at: ago(5 * HOUR),
  text: "I'll book the minibus if we go over thirty people.",
});

const HEADCOUNT = dmStoryMessage({
  id: "dm-x-headcount",
  from: DM_STORY_PARTNER,
  at: ago(3 * HOUR),
  text: "Final count is twenty four, so we all fit in the cars.",
});

const HAT = dmStoryMessage({
  id: "dm-x-hat",
  from: DM_STORY_PARTNER,
  at: ago(4 * HOUR),
  text: "If the venue answers before Friday I'll eat my hat.",
});

const LATER = dmStoryMessage({
  id: "dm-x-later",
  from: DM_STORY_PARTNER,
  at: ago(20 * MINUTE),
  text: "Contract will be Thursday now, legal wants one more read.",
});

const chronological = Order.mapInput(Order.number, ({ createdAt }: DmStoryMessage) => createdAt);

const thread = (...added: ReadonlyArray<DmStoryMessage>) =>
  Array.sort([...DM_EXTRAS_THREAD, ...added], chronological);

const [OTHER_PROMISES, CONTRACT_PROMISES] = Array.partition(
  DM_STORY_PROMISES,
  ({ id }) => id === "promise-contract",
);

const DM_MOVES: Readonly<Record<string, Partial<PromiseRow>>> = {
  "promise-confirm": {
    dmMessageId: DM_EXTRAS_LINES.REDATE.id,
    dueAt: DM_STORY_NOW + 5 * DAY,
    movedFromDueAt: DM_STORY_NOW + 3 * DAY,
    movedAt: DM_EXTRAS_LINES.REDATE.createdAt + MINUTE,
  },
  "promise-contract": {
    dmMessageId: LATER.id,
    dueAt: DM_STORY_NOW + 3 * DAY,
    movedFromDueAt: DM_STORY_NOW + DAY,
    movedAt: LATER.createdAt + MINUTE,
  },
};

export const PROMISE_RECHECK_STORIES: Record<PromiseRecheckScenario, DmExtrasStory> = {
  done: {
    ...DM_EXTRAS_PLAIN,
    messages: thread(SENT),
    promises: OTHER_PROMISES,
    closedPromises: Array.map(CONTRACT_PROMISES, (row) =>
      storyPromiseClosedByReintersect(row, {
        status: "done",
        at: SENT.createdAt + 2 * MINUTE,
        evidence: { source: "dm", messageId: SENT.id },
      }),
    ),
  },
  removed: {
    ...DM_EXTRAS_PLAIN,
    messages: thread(MINIBUS, HEADCOUNT),
    promises: DM_STORY_PROMISES,
    closedPromises: [
      storyPromiseClosedByReintersect(
        dmStoryPromise({
          id: "promise-minibus",
          owner: VIEWER,
          counterpart: PARTNER,
          message: MINIBUS,
          text: "Book the minibus",
          dueAt: DM_STORY_NOW + 2 * DAY,
        }),
        {
          status: "dropped",
          at: HEADCOUNT.createdAt + 2 * MINUTE,
          evidence: { source: "dm", messageId: HEADCOUNT.id },
          kind: "conditional",
        },
      ),
    ],
  },
  removedWithoutLine: {
    ...DM_EXTRAS_PLAIN,
    messages: thread(HAT),
    promises: DM_STORY_PROMISES,
    closedPromises: [
      storyPromiseClosedByReintersect(
        dmStoryPromise({
          id: "promise-hat",
          owner: PARTNER,
          counterpart: VIEWER,
          message: HAT,
          text: "Eat my hat",
          dueAt: DM_STORY_NOW + 4 * DAY,
        }),
        { status: "dropped", at: HAT.createdAt + HOUR, kind: "joke" },
      ),
    ],
  },
  moved: {
    ...DM_EXTRAS_PLAIN,
    messages: thread(DM_EXTRAS_LINES.REDATE, LATER),
    promises: Array.map(DM_STORY_PROMISES, (row) => ({ ...row, ...DM_MOVES[row.id] })),
  },
};

const ADA: DmStoryPerson = {
  id: "member-ada",
  user: { firstName: "Ada", lastName: "Okafor", image: null, imageTransformedAt: null },
};

const KAI_PERSON: FixturePerson = { id: "kai", name: "Kai Brennan", kind: "member" };

const MIRA_PERSON: FixturePerson = { id: "mira", name: "Mira Santos", kind: "member" };

const SHIPPED = {
  id: "kai-shipped",
  minutes: 6,
  text: "discount is on the pricing page now, and the toggle is gone",
};

const FOUND = {
  id: "mira-found",
  minutes: 8,
  text: "found it, the reconnect drops the typing state. nothing to do with the sender name",
};

const REDATE_MINUTES = 10;

const SHIPPED_ROW = message({
  id: SHIPPED.id,
  author: STORY_PEOPLE.KAI,
  minutes: SHIPPED.minutes,
  conversation: STORY_LABELS.PRICING,
  text: [SHIPPED.text],
});

export const CIRCLE_RECHECK_ROWS: Record<CircleRecheckScenario, ReadonlyArray<ChatMessageRow>> = {
  done: [SHIPPED_ROW],
  bystander: [SHIPPED_ROW],
  removed: [
    message({
      id: FOUND.id,
      author: STORY_PEOPLE.MIRA,
      minutes: FOUND.minutes,
      conversation: STORY_LABELS.TYPING,
      text: [FOUND.text],
    }),
  ],
  moved: [
    message({
      id: CIRCLE_REDATE_MESSAGE_ID,
      author: STORY_PEOPLE.THEO,
      minutes: REDATE_MINUTES,
      conversation: STORY_LABELS.TYPING,
      text: ["make that tomorrow morning, I'm out tonight"],
    }),
  ],
};

const CIRCLE_CITED = [
  citedRow({
    id: SHIPPED.id,
    person: KAI_PERSON,
    text: SHIPPED.text,
    createdAt: at(SHIPPED.minutes),
  }),
  citedRow({
    id: FOUND.id,
    person: MIRA_PERSON,
    text: FOUND.text,
    createdAt: at(FOUND.minutes),
  }),
];

export type PromiseStoryLoad = "ready" | "loading" | "empty";

interface CircleRecheckOptions {
  readonly scenario: CircleRecheckScenario;
  readonly teamId: string;
  readonly now: number;
  readonly load?: PromiseStoryLoad;
  readonly reopenedIds?: ReadonlySet<string>;
}

const circleRecheckRows = ({ scenario, teamId, now }: CircleRecheckOptions) => {
  const rollback = circleStoryPromise({
    id: "promise-rollback",
    owner: DM_STORY_VIEWER,
    messageId: "theo-follow",
    teamId,
    text: "Roll the sender name back if it's the culprit",
    dueAt: now + 4 * HOUR,
  });
  const discount = circleStoryPromise({
    id: "promise-discount",
    owner: CIRCLE_STORY_KAI,
    counterpart: scenario === "bystander" ? ADA : DM_STORY_VIEWER,
    messageId: "kai-pricing",
    teamId,
    text: "Put the launch discount on the pricing page",
    dueAt: now + 4 * DAY,
  });

  if (scenario === "moved") {
    const moved: PromiseRow = {
      ...rollback,
      chatMessageId: CIRCLE_REDATE_MESSAGE_ID,
      dueAt: now + 18 * HOUR,
      movedFromDueAt: now + 4 * HOUR,
      movedAt: at(REDATE_MINUTES) + MINUTE,
    };

    return { promises: [moved, discount], closedPromises: [] };
  }
  if (scenario === "removed") {
    const removed = storyPromiseClosedByReintersect(rollback, {
      status: "dropped",
      at: at(FOUND.minutes) + 2 * MINUTE,
      evidence: { source: "circleChat", messageId: FOUND.id },
      kind: "conditional",
    });

    return { promises: [discount], closedPromises: [removed] };
  }

  const shipped = storyPromiseClosedByReintersect(discount, {
    status: "done",
    at: at(SHIPPED.minutes) + 2 * MINUTE,
    evidence: { source: "circleChat", messageId: SHIPPED.id },
  });

  return { promises: [rollback], closedPromises: [shipped] };
};

const decodeRef = Schema.decodeUnknownOption(Schema.Struct({ ref: Schema.String }));

const NOTHING_REOPENED: ReadonlySet<string> = new Set();

const view = (current: unknown): StoryZeroView => ({ current, details: COMPLETE });

export const circleRecheckViewFor = (options: CircleRecheckOptions) => {
  const { load = "ready", reopenedIds = NOTHING_REOPENED } = options;
  const rows = withReopenedStoryPromises(circleRecheckRows(options), reopenedIds);
  const listed = (shown: ReadonlyArray<PromiseRow>) => {
    if (load === "loading") return view(undefined);

    return view(load === "ready" ? shown : []);
  };

  return (queryName: string | undefined, args: unknown) => {
    if (queryName === "dmExtras.circlePromises") return listed(rows.promises);
    if (queryName === "dmExtras.circlePromisesClosedByReintersect") {
      return listed(rows.closedPromises);
    }
    if (queryName !== "citations.citedMessage") return view(undefined);

    return view(
      Option.getOrUndefined(
        Option.flatMap(decodeRef(args), ({ ref }) =>
          Array.findFirst(CIRCLE_CITED, ({ id }) => id === ref),
        ),
      ),
    );
  };
};
