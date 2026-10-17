// i18n-ignore-file: story fixtures standing in for machine-written chat and catch-up data
import type { StoryZeroView } from "$lib/components/agents/storyZero";
import type { CardSummarySource, NudgeSource } from "$lib/components/circleChat/rowSources";
import type { ConversationPhase } from "$lib/components/circleChat/types";
import type { FakeStreamRow, FixturePerson } from "$lib/story/chatPlayground/chatRowFixtures";
import { deterministicUlid } from "@reintersect/database/ulid";
import { Array, Option, pipe, Schema } from "effect";
import { COMPLETE, ERRORED, UNKNOWN } from "$lib/components/agents/storyZero";
import { at } from "$lib/components/circleChat/chat/chatStoryFixtures";
import {
  cardRow,
  citedRow,
  memberIdOf,
  memberRow,
  messageEntry,
  messageSource,
  nudgeRow,
} from "$lib/story/chatPlayground/chatRowFixtures";
import { readStateFixture, teamHeadFixture } from "$lib/story/turnStateFixtures";

export const MACHINE_STORY_TEAM = { id: "team-launch", slug: "launch" } as const;

export const MACHINE_STORY_VIEWER = memberIdOf("theo");

export const STORY_PERSON = {
  ada: { id: "ada", name: "Ada Okafor", kind: "member" },
  kai: { id: "kai", name: "Kai Brennan", kind: "member" },
  mira: { id: "mira", name: "Mira Santos", kind: "member" },
  theo: { id: "theo", name: "Theo Lindqvist", kind: "member" },
  reintersect: { id: "reintersect", name: "Reintersect", kind: "agent" },
} satisfies Record<string, FixturePerson>;

const LAST_VISIT_MINUTES = 90;

export const LAST_VISIT_ENTRY = deterministicUlid(at(LAST_VISIT_MINUTES), "read-watermark");

const view = (current: unknown): StoryZeroView => ({ current, details: COMPLETE });

const LOADING: StoryZeroView = { current: [], details: UNKNOWN };

const FAILED: StoryZeroView = { current: [], details: ERRORED };

export interface StoryCardOptions {
  readonly id: string;
  readonly title: string;
  readonly phase: ConversationPhase;
  readonly changedMinutes: number;
  readonly createdMinutes?: number;
  readonly waitingOnViewer?: boolean;
  readonly agreed?: { readonly statement: string | null; readonly messageId: string };
}

export const storyCard = (options: StoryCardOptions): CardSummarySource => ({
  ...cardRow({
    conversation: options.id,
    title: options.title,
    titleSource: "machine",
    phase: options.phase,
    phaseSource: "machine",
    phaseChangedAt: at(options.changedMinutes),
    createdAt: at(options.createdMinutes ?? 60 * 30),
    lastMessageAt: at(options.changedMinutes),
    whereStands: null,
    starter: STORY_PERSON.ada,
    members: options.waitingOnViewer
      ? [
          {
            memberId: MACHINE_STORY_VIEWER,
            participant: true,
            waitingOn: true,
            member: memberRow(STORY_PERSON.theo),
          },
        ]
      : [],
    statusChanges: [],
    commentCount: 6,
    agreed:
      options.agreed === undefined
        ? null
        : {
            statement: options.agreed.statement ?? "",
            messageId: options.agreed.messageId,
            at: at(options.changedMinutes),
          },
    decided: false,
  }),
  id: options.id,
  agreedStatement: options.agreed?.statement ?? null,
});

const TYPING = storyCard({
  id: "typing",
  title: "Typing indicators acting weird",
  phase: "waiting",
  changedMinutes: 42,
  waitingOnViewer: true,
});

const PRICING = storyCard({
  id: "pricing",
  title: "Drop the annual toggle on pricing",
  phase: "agreed",
  changedMinutes: 40,
});

const SAML = storyCard({
  id: "saml",
  title: "SAML for the Hexclave pilot",
  phase: "doing",
  changedMinutes: 20,
  createdMinutes: 25,
});

const STATUS_PAGE = storyCard({
  id: "status-page",
  title: "Status page vendor",
  phase: "discussing",
  changedMinutes: 60,
  createdMinutes: 65,
});

const WELCOME_EMAIL = storyCard({
  id: "welcome-email",
  title: "Welcome email sends twice",
  phase: "done",
  changedMinutes: 30,
});

export type LoopStoryState = "all" | "waitingOnly" | "empty" | "loading" | "error" | "firstVisit";

const CATCH_UP: Record<LoopStoryState, ReadonlyArray<CardSummarySource>> = {
  all: [SAML, WELCOME_EMAIL, PRICING, TYPING, STATUS_PAGE],
  waitingOnly: [TYPING],
  empty: [],
  loading: [],
  error: [],
  firstVisit: [SAML, PRICING, TYPING],
};

export const membershipRow = (chatReadEntryId: string | null) => ({
  id: `team-member-${MACHINE_STORY_VIEWER}`,
  teamId: MACHINE_STORY_TEAM.id,
  memberId: MACHINE_STORY_VIEWER,
  ...readStateFixture({ id: `team-member-${MACHINE_STORY_VIEWER}`, chatReadEntryId }),
  chatNotificationMode: "conversations",
  team: {
    id: MACHINE_STORY_TEAM.id,
    slug: MACHINE_STORY_TEAM.slug,
    kind: "chat",
    ...teamHeadFixture({ id: MACHINE_STORY_TEAM.id }),
    connectPeer: undefined,
  },
});

export const loopStripView =
  (state: LoopStoryState) =>
  (queryName: string | undefined): StoryZeroView => {
    if (queryName === "circleChat.membership") {
      return view(membershipRow(state === "firstVisit" ? null : LAST_VISIT_ENTRY));
    }
    if (queryName !== "circleChat.catchUp") return view(undefined);
    if (state === "loading") return LOADING;
    if (state === "error") return FAILED;

    return view(CATCH_UP[state]);
  };

export const agreedNudgeFixture = (card: CardSummarySource, text: string): NudgeSource =>
  nudgeRow(
    { ...card, statusChanges: [] },
    {
      agreedMessage: citedRow({
        id: card.agreedMessageId ?? `agreed-${card.id}`,
        person: STORY_PERSON.ada,
        text,
        createdAt: card.agreedAt ?? card.phaseChangedAt,
      }),
      dismissed: false,
    },
  );

const PRICING_NUDGE = agreedNudgeFixture(
  storyCard({
    id: "pricing",
    title: "Drop the annual toggle on pricing",
    phase: "agreed",
    changedMinutes: 40,
    agreed: {
      statement: "Drop the annual toggle; annual stays a sales-call option.",
      messageId: "ada-pricing",
    },
  }),
  "ok fine, kill the toggle. annual only comes up on sales calls anyway",
);

const CHECKLIST_NUDGE = agreedNudgeFixture(
  storyCard({
    id: "launch-checklist",
    title: "Launch checklist for Tuesday",
    phase: "agreed",
    changedMinutes: 120,
    agreed: {
      statement: "Ship Tuesday at 9am; Kai owns the status page during launch.",
      messageId: "ada-ship",
    },
  }),
  "ok let's ship tuesday 9am, kai has the status page",
);

const SSO_NUDGE = agreedNudgeFixture(
  storyCard({
    id: "hexclave-sso",
    title: "SSO doc for Hexclave",
    phase: "agreed",
    changedMinutes: 300,
    agreed: { statement: null, messageId: "ada-sso" },
  }),
  "fine by me, send them the short version and keep the full one for procurement",
);

const LONG_NUDGE = agreedNudgeFixture(
  storyCard({
    id: "northwind",
    title: "Northwind contract, procurement review and the shorter security summary for legal",
    phase: "agreed",
    changedMinutes: 15,
    agreed: {
      statement:
        "Send Northwind the two-page security summary now and the full DPA after their legal team signs off, so the pilot can start next week.",
      messageId: "ada-northwind",
    },
  }),
  "agreed, short summary now, full DPA after legal. let's not block the pilot on procurement",
);

export type NudgeStoryState =
  | "one"
  | "several"
  | "writing"
  | "noStatement"
  | "long"
  | "empty"
  | "loading";

const NUDGES: Record<NudgeStoryState, ReadonlyArray<NudgeSource>> = {
  one: [PRICING_NUDGE],
  several: [PRICING_NUDGE, CHECKLIST_NUDGE, SSO_NUDGE],
  writing: [PRICING_NUDGE, CHECKLIST_NUDGE],
  noStatement: [SSO_NUDGE],
  long: [LONG_NUDGE],
  empty: [],
  loading: [],
};

export const nudgeIds = (variant: NudgeStoryState) => Array.map(NUDGES[variant], ({ id }) => id);

interface NudgeViewOptions {
  readonly variant: NudgeStoryState;
  readonly hidden: ReadonlySet<string>;
  readonly writing: ReadonlySet<string>;
}

const withDecisionRun = (row: NudgeSource, writing: ReadonlySet<string>) => ({
  ...row,
  post: {
    ...row.post,
    latestDecisionRun: writing.has(row.id)
      ? { id: `decision-run-${row.id}`, status: "composing" }
      : null,
  },
});

export const nudgeView =
  ({ variant, hidden, writing }: NudgeViewOptions) =>
  (queryName: string | undefined): StoryZeroView => {
    if (queryName !== "circleChat.agreedNudges") return view(undefined);
    if (variant === "loading") return LOADING;

    const inFlight = variant === "writing" ? new Set([PRICING_NUDGE.id, ...writing]) : writing;

    return view(
      Array.filterMap(NUDGES[variant], (row) =>
        hidden.has(row.id) ? Option.none() : Option.some(withDecisionRun(row, inFlight)),
      ),
    );
  };

interface CitedStoryMessage {
  readonly id: string;
  readonly person: FixturePerson;
  readonly text: string;
  readonly minutes: number;
}

const CITED_MESSAGES: ReadonlyArray<CitedStoryMessage> = [
  {
    id: "ada-annual",
    person: STORY_PERSON.ada,
    text: "ok fine, kill the toggle. annual only comes up on sales calls anyway",
    minutes: 60 * 24 * 6,
  },
  {
    id: "mira-sso",
    person: STORY_PERSON.mira,
    text: "SSO doc for Hexclave is in the Hexclave folder under Security, short version on top",
    minutes: 60 * 24 * 4,
  },
  {
    id: "ada-ship",
    person: STORY_PERSON.ada,
    text: "ok let's ship tuesday 9am, kai has the status page",
    minutes: 60 * 24 * 3,
  },
  {
    id: "kai-dkim",
    person: STORY_PERSON.kai,
    text: "checked: invites go to spam until the DKIM record is live, DNS change is queued",
    minutes: 60 * 24,
  },
];

const citedEntry = (message: CitedStoryMessage): FakeStreamRow =>
  messageEntry(
    deterministicUlid(at(message.minutes), message.id),
    messageSource({
      id: message.id,
      person: message.person,
      text: message.text,
      createdAt: at(message.minutes),
      postId: null,
      filing: "machine",
    }),
  );

const decodeKey = Schema.decodeUnknownOption(Schema.Struct({ key: Schema.String }));

export const citedStreamEntry = (args: unknown) =>
  pipe(
    decodeKey(args),
    Option.flatMap(({ key }) => Array.findFirst(CITED_MESSAGES, (message) => message.id === key)),
    Option.map(citedEntry),
  );

export const citationView = (queryName: string | undefined, args: unknown): StoryZeroView =>
  view(
    queryName === "circleChat.streamEntry"
      ? Option.getOrUndefined(citedStreamEntry(args))
      : undefined,
  );
