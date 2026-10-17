import type { ScriptMessage } from "@reintersect/chat-structuring";
import type { ConversationPhase } from "@reintersect/effect/schema";
import type { StoryZeroView } from "$lib/components/agents/storyZero";
import type {
  CardFixture,
  FakeStreamRow,
  FixturePerson,
} from "$lib/story/chatPlayground/chatRowFixtures";
import {
  defineScript,
  isEventKind,
  LAUNCH_WEEK_TANGLE,
  SMALLTALK,
  scriptMessages,
} from "@reintersect/chat-structuring";
import { Array, Option, Order, pipe, Schema } from "effect";
import { plainTextDoc } from "$lib/components/agents/composer/plainTextDoc";
import { COMPLETE, ERRORED, UNKNOWN } from "$lib/components/agents/storyZero";
import {
  actorIdOf,
  actorRow,
  cardRow,
  citedRow,
  entryIdOf,
  memberIdOf,
  messageEntry,
  messageSource,
  PLAYGROUND_TEAM_ID,
  PLAYGROUND_TEAM_SLUG,
  reactionRow,
} from "$lib/story/chatPlayground/chatRowFixtures";
import { postCountsFixture } from "$lib/story/turnStateFixtures";

const SCRIPT = defineScript(LAUNCH_WEEK_TANGLE);
const START = Date.parse(SCRIPT.startAt);
const HOUR = 3_600_000;

const at = (ms: number) => START + ms;

export const STREAM_STORY_NOW = at(HOUR / 4);
export const STREAM_STORY_TEAM = { id: PLAYGROUND_TEAM_ID, slug: PLAYGROUND_TEAM_SLUG } as const;
export const STREAM_STORY_VIEWER = memberIdOf("theo");

const PHASES: Readonly<Record<string, ConversationPhase>> = {
  "hero-copy": "done",
  "team-price": "agreed",
  "invite-spam": "doing",
};

const personOf = (id: string): FixturePerson =>
  Option.getOrElse(
    Array.findFirst(SCRIPT.people, (person) => person.id === id),
    (): FixturePerson => ({ id, name: id, kind: "member" }),
  );

const MESSAGES = scriptMessages(SCRIPT);
const REACTIONS = Array.filter(SCRIPT.events, isEventKind("reaction"));
const EDITS = Array.filter(SCRIPT.events, isEventKind("edit"));

const commentIdOf = (id: string) => `launch.${id}`;

const entryOf = (message: ScriptMessage) => entryIdOf(at(message.atMs), message.id);

const cardFor = (key: string) => {
  const filed = Array.filter(MESSAGES, (message) => message.gold === key);
  const [first] = filed;
  const last = filed.at(-1);

  return cardRow({
    conversation: key,
    title: SCRIPT.conversations.find((conversation) => conversation.key === key)?.title ?? key,
    titleSource: "machine",
    phase: PHASES[key] ?? "discussing",
    phaseSource: "machine",
    phaseChangedAt: at(last?.atMs ?? 0),
    createdAt: at(first?.atMs ?? 0),
    lastMessageAt: at(last?.atMs ?? 0),
    whereStands: null,
    starter: personOf(first?.authorId ?? "ada"),
    members: [],
    statusChanges: [],
    commentCount: filed.length,
    agreed: null,
    decided: false,
  });
};

const CARDS = new Map(Array.map(SCRIPT.conversations, ({ key }) => [key, cardFor(key)] as const));

const replyFor = (message: ScriptMessage) =>
  Option.getOrUndefined(
    Option.map(
      Array.findFirst(MESSAGES, (candidate) => candidate.id === message.replyToId),
      (replied) => ({
        ...citedRow({
          id: commentIdOf(replied.id),
          person: personOf(replied.authorId),
          text: replied.text,
          createdAt: at(replied.atMs),
        }),
        streamEntry: { id: entryOf(replied) },
      }),
    ),
  );

const messageRowFor = (message: ScriptMessage): FakeStreamRow => {
  const card = message.gold === SMALLTALK ? undefined : CARDS.get(message.gold);
  const edit = EDITS.find((candidate) => candidate.messageId === message.id);

  return messageEntry(
    entryOf(message),
    messageSource({
      id: commentIdOf(message.id),
      person: personOf(message.authorId),
      text: edit?.text ?? message.text,
      createdAt: at(message.atMs),
      postId: card?.id ?? null,
      filing: "machine",
      editedAt: edit === undefined ? null : at(edit.atMs),
      replyTo: replyFor(message),
      reactions: Array.map(
        Array.filter(REACTIONS, (candidate) => candidate.messageId === message.id),
        (candidate, index) =>
          reactionRow({
            id: `reaction-${message.id}-${index}`,
            emoji: candidate.emoji,
            person: personOf(candidate.actorId),
          }),
      ),
    }),
  );
};

const ADA = personOf("ada");
const ANCHOR_CARD = cardRow({
  conversation: "launch-checklist",
  title: "Launch checklist for Tuesday",
  titleSource: "person",
  phase: "doing",
  phaseSource: "machine",
  phaseChangedAt: at(-2 * HOUR),
  createdAt: at(-20 * HOUR),
  lastMessageAt: at(-2 * HOUR),
  whereStands: null,
  starter: ADA,
  members: [],
  statusChanges: [],
  commentCount: 14,
  agreed: null,
  decided: false,
});

const ANCHOR: FakeStreamRow = {
  id: entryIdOf(at(-20 * HOUR), "launch-checklist"),
  teamId: PLAYGROUND_TEAM_ID,
  kind: "conversation",
  messageId: null,
  postId: ANCHOR_CARD.id,
  callId: null,
  createdAt: at(-20 * HOUR),
  message: undefined,
  call: undefined,
  post: {
    id: ANCHOR_CARD.id,
    content: plainTextDoc(
      "Everything that has to be true before we publish on Tuesday: pricing page, invite emails, demo video, maker comment. Shout if I missed something.",
    ),
    ...postCountsFixture({ id: ANCHOR_CARD.id, commentCount: 14, updatedAt: at(-2 * HOUR) }),
    authorId: actorIdOf(ADA),
    author: actorRow(ADA),
    card: ANCHOR_CARD,
    reactions: [],
  },
};

export const STREAM_STORY_CARDS = [...CARDS.values(), ANCHOR_CARD];

const byId = Order.mapInput(Order.string, ({ id }: FakeStreamRow) => id);

export const STREAM_STORY_ROWS = Array.sort([ANCHOR, ...Array.map(MESSAGES, messageRowFor)], byId);

export const streamEntryIdOf = (scriptMessageId: string) =>
  STREAM_STORY_ROWS.find((row) => row.messageId === commentIdOf(scriptMessageId))?.id ?? null;

export const streamMessageIdOf = commentIdOf;

const PageArgs = Schema.Struct({
  dir: Schema.optional(Schema.Literal("forward", "backward")),
  limit: Schema.optional(Schema.Number),
  inclusive: Schema.optional(Schema.Boolean),
  key: Schema.optional(Schema.String),
  start: Schema.optional(
    Schema.NullOr(Schema.Struct({ id: Schema.optional(Schema.NullOr(Schema.String)) })),
  ),
});

const decodeArgs = Schema.decodeUnknownOption(PageArgs);

const decodeRef = Schema.decodeUnknownOption(Schema.Struct({ ref: Schema.String }));

const citedMessageOf = (args: unknown) =>
  pipe(
    decodeRef(args),
    Option.flatMap(({ ref }) =>
      Option.fromNullable(STREAM_STORY_ROWS.find((row) => row.messageId === ref)),
    ),
    Option.flatMap((row) =>
      Option.map(Option.fromNullable(row.message), (message) => ({
        ...message,
        teamId: PLAYGROUND_TEAM_ID,
        repliesToId: null,
        team: { slug: PLAYGROUND_TEAM_SLUG },
        streamEntry: { id: row.id },
      })),
    ),
    Option.getOrUndefined,
  );

const page = (rows: ReadonlyArray<FakeStreamRow>, args: unknown) => {
  const options = Option.getOrUndefined(decodeArgs(args));
  const ordered = options?.dir === "backward" ? Array.reverse(rows) : rows;
  const startId = options?.start?.id ?? null;
  const index = startId === null ? -1 : ordered.findIndex((row) => row.id === startId);
  const from = index === -1 ? 0 : index + (options?.inclusive ? 0 : 1);

  return ordered.slice(from, from + (options?.limit ?? ordered.length));
};

export type StreamStoryState = "loading" | "error" | "empty" | "populated";

interface StreamViewOptions {
  readonly state: StreamStoryState;
  readonly readThrough: string | null;
  readonly rows?: ReadonlyArray<FakeStreamRow>;
  readonly cards?: ReadonlyArray<CardFixture>;
}

const PostArgs = Schema.Struct({ postId: Schema.String });

const decodePost = Schema.decodeUnknownOption(PostArgs);

const cardOf = (cards: ReadonlyArray<CardFixture>, args: unknown) =>
  pipe(
    decodePost(args),
    Option.flatMap(({ postId }) => Array.findFirst(cards, (card) => card.id === postId)),
    Option.getOrUndefined,
  );

const view = (current: unknown): StoryZeroView => ({ current, details: COMPLETE });

const membershipOf = (rows: ReadonlyArray<FakeStreamRow>, readThrough: string | null) => ({
  id: `team-member-${STREAM_STORY_VIEWER}`,
  teamId: PLAYGROUND_TEAM_ID,
  memberId: STREAM_STORY_VIEWER,
  legacyChatReadEntryId: null,
  legacyLastSeenActivityId: null,
  readState: {
    id: `team-member-${STREAM_STORY_VIEWER}`,
    chatReadEntryId: readThrough,
    lastSeenActivityId: null,
    updatedAt: STREAM_STORY_NOW,
  },
  chatNotificationMode: "conversations",
  team: {
    id: PLAYGROUND_TEAM_ID,
    slug: PLAYGROUND_TEAM_SLUG,
    kind: "chat",
    legacyLatestStreamEntryId: null,
    legacyLatestActivityId: null,
    legacyPostCount: 0,
    legacyEventCount: 0,
    head: {
      id: PLAYGROUND_TEAM_ID,
      latestStreamEntryId: rows.at(-1)?.id ?? null,
      latestActivityId: null,
      postCount: 0,
      eventCount: rows.length,
      createdAt: START,
      updatedAt: STREAM_STORY_NOW,
    },
  },
});

const entryOfKey = (rows: ReadonlyArray<FakeStreamRow>, args: unknown) => {
  const key = Option.getOrUndefined(decodeArgs(args))?.key;

  return rows.find((row) => row.id === key || row.messageId === key);
};

interface StreamPageViewOptions {
  readonly state: StreamStoryState;
  readonly rows: ReadonlyArray<FakeStreamRow>;
  readonly args: unknown;
}

const streamPageView = ({ state, rows, args }: StreamPageViewOptions): StoryZeroView => {
  if (state === "loading") return { current: [], details: UNKNOWN };
  if (state === "error") return { current: [], details: ERRORED };

  return view(page(rows, args));
};

export const streamViewFor =
  ({
    state,
    readThrough,
    rows: populated = STREAM_STORY_ROWS,
    cards = STREAM_STORY_CARDS,
  }: StreamViewOptions) =>
  (queryName: string | undefined, args: unknown): StoryZeroView => {
    const rows = state === "populated" ? populated : [];

    if (queryName === "circleChat.membership") return view(membershipOf(rows, readThrough));
    if (queryName === "citations.citedMessage") return view(citedMessageOf(args));
    if (queryName === "circleChat.streamCard") return view(cardOf(cards, args));
    if (queryName === "circleChat.streamEntry") return view(entryOfKey(rows, args));
    if (queryName !== "circleChat.stream") return view(undefined);

    return streamPageView({ state, rows, args });
  };
