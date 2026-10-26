// i18n-ignore-file: storybook fixtures
import type { StoryZeroView } from "$lib/components/agents/storyZero";
import type { ConversationSpec, StoryCard } from "./paneStoryFixtures";
import { SMALLTALK, scriptMessages } from "@reintersect/chat-structuring";
import { deterministicUlid } from "@reintersect/database/ulid";
import { Array, Option, Schema } from "effect";
import { COMPLETE, ERRORED, UNKNOWN } from "$lib/components/agents/storyZero";
import {
  entryIdOf,
  memberIdOf,
  memberRow,
  messageEntry,
  messageSource,
  PLAYGROUND_TEAM_ID,
  PLAYGROUND_TEAM_SLUG,
} from "$lib/story/chatPlayground/chatRowFixtures";
import { readStateFixture, teamHeadFixture } from "$lib/story/turnStateFixtures";
import { commentIdOf, personIn, STORY_STATUSES, storyCard, storyEvents } from "./paneStoryFixtures";
import { STORY_MODEL_PROVIDERS, storyPost } from "./paneStoryPosts";
import { BACKEND, BACKEND_SPECS, STORY_READ_THROUGH, STORY_VIEWER } from "./paneStorySpecs";

export type StoryViewFor = (queryName: string | undefined, args: unknown) => StoryZeroView;

export type PaneStoryState =
  | "ready"
  | "loading"
  | "eventsLoading"
  | "eventsFailed"
  | "notFound"
  | "error";

const Args = Schema.Struct({
  postId: Schema.optional(Schema.String),
  decisionId: Schema.optional(Schema.String),
  rowKey: Schema.optional(Schema.String),
  key: Schema.optional(Schema.String),
  dir: Schema.optional(Schema.Literal("forward", "backward")),
  limit: Schema.optional(Schema.Number),
  inclusive: Schema.optional(Schema.Boolean),
  start: Schema.optional(
    Schema.NullOr(Schema.Struct({ id: Schema.optional(Schema.NullOr(Schema.String)) })),
  ),
});

export const decodeStoryArgs = Schema.decodeUnknownOption(Args);

export const view = (current: unknown): StoryZeroView => ({ current, details: COMPLETE });

export const LOADING_ONE: StoryZeroView = { current: undefined, details: UNKNOWN };

export const LOADING_MANY: StoryZeroView = { current: [], details: UNKNOWN };

export const FAILED: StoryZeroView = { current: undefined, details: ERRORED };

export const page = <A extends { readonly id: string }>(rows: ReadonlyArray<A>, args: unknown) => {
  const options = Option.getOrUndefined(decodeStoryArgs(args));
  const ordered = options?.dir === "backward" ? Array.reverse(rows) : rows;
  const startId = options?.start?.id ?? null;
  const index = startId === null ? -1 : ordered.findIndex((row) => row.id === startId);
  const from = index === -1 ? 0 : index + (options?.inclusive ? 0 : 1);

  return ordered.slice(from, from + (options?.limit ?? ordered.length));
};

export const STORY_TEAM = { id: PLAYGROUND_TEAM_ID, slug: PLAYGROUND_TEAM_SLUG } as const;

export const storyCards = (specs: ReadonlyArray<ConversationSpec>) =>
  new Map(
    Array.map(specs, (spec) => {
      const card = storyCard(spec);

      return [card.id, { spec, card }] as const;
    }),
  );

export const BACKEND_CARDS = storyCards(BACKEND_SPECS);

const cardForKey = (key: string) =>
  Array.findFirst(Array.fromIterable(BACKEND_CARDS.values()), ({ spec }) => spec.key === key);

export const STORY_STREAM = Array.map(scriptMessages(BACKEND), (message) => {
  const found = message.gold === SMALLTALK ? Option.none() : cardForKey(message.gold);
  const card = Option.getOrUndefined(Option.map(found, ({ card: row }) => row));

  return messageEntry(
    entryIdOf(message.atMs, message.id),
    messageSource({
      id: commentIdOf(BACKEND, message.id),
      person: personIn(BACKEND, message.authorId),
      text: message.text,
      createdAt: Date.parse(BACKEND.startAt) + message.atMs,
      postId: card?.id ?? null,
      filing: "machine",
    }),
  );
});

export const statusRows = Array.map(STORY_STATUSES, (status, position) => ({
  ...status,
  teamId: PLAYGROUND_TEAM_ID,
  state: "active",
  position,
  examplePostIds: [],
}));

export const membershipRow = {
  id: `team-member-${STORY_VIEWER}`,
  teamId: PLAYGROUND_TEAM_ID,
  memberId: STORY_VIEWER,
  ...readStateFixture({
    id: `team-member-${STORY_VIEWER}`,
    chatReadEntryId: deterministicUlid(STORY_READ_THROUGH, "story-read"),
  }),
  chatNotificationMode: "conversations",
  team: {
    id: PLAYGROUND_TEAM_ID,
    slug: PLAYGROUND_TEAM_SLUG,
    kind: "chat",
    external: false,
    connectPeer: undefined,
    ...teamHeadFixture({
      id: PLAYGROUND_TEAM_ID,
      latestStreamEntryId: STORY_STREAM.at(-1)?.id ?? null,
    }),
  },
};

export const circleRow = {
  id: PLAYGROUND_TEAM_ID,
  slug: PLAYGROUND_TEAM_SLUG,
  name: "Backend",
  emoji: "🛠️",
  kind: "chat",
  external: false,
  ...teamHeadFixture({ id: PLAYGROUND_TEAM_ID, postCount: BACKEND_SPECS.length }),
  teamMembers: Array.map(BACKEND.people, (person) => ({
    id: `team-member-${person.id}`,
    memberId: memberIdOf(person.id),
    member: memberRow(person),
  })),
  bookmarks: [],
};

interface PaneViewOptions {
  readonly state: PaneStoryState;
  readonly resources?: number;
  readonly cards: ReadonlyMap<
    string,
    { readonly spec: ConversationSpec; readonly card: StoryCard }
  >;
}

const SHARED_VIEWS: Readonly<Record<string, (args: unknown) => StoryZeroView>> = {
  "circleChat.stream": (args) => view(page(STORY_STREAM, args)),
  "circleChat.streamEntry": (args) => {
    const key = Option.getOrUndefined(decodeStoryArgs(args))?.key;

    return view(STORY_STREAM.find((row) => row.id === key || row.messageId === key));
  },
  "circleChat.streamCard": (args) => {
    const postId = Option.getOrUndefined(decodeStoryArgs(args))?.postId;

    return view(BACKEND_CARDS.get(postId ?? "")?.card);
  },
  "circleChat.membership": () => view(membershipRow),
  "circleChat.statuses": () => view(statusRows),
  "circles.thisCircle": () => view(circleRow),
  "posts.reference": () => view(undefined),
  "ai.modelProviders": () => view(STORY_MODEL_PROVIDERS),
};

interface PaneQuery {
  readonly state: PaneStoryState;
  readonly resources: number;
  readonly found: { readonly spec: ConversationSpec; readonly card: StoryCard } | undefined;
  readonly rowKey: string | undefined;
  readonly args: unknown;
}

const cardView = ({ state, found }: PaneQuery) => {
  if (state === "loading") return LOADING_ONE;
  if (state === "error") return FAILED;

  return view(state === "notFound" ? undefined : found?.card);
};

const eventsView = ({ state, found, args }: PaneQuery) => {
  if (state === "loading" || state === "eventsLoading") return LOADING_MANY;
  if (state === "eventsFailed") return FAILED;

  return view(found === undefined ? [] : page(storyEvents(found.spec), args));
};

const eventView = ({ found, rowKey }: PaneQuery) =>
  view(
    (found === undefined ? [] : storyEvents(found.spec)).find(
      (event) => event.id === rowKey || event.replyId === rowKey,
    ),
  );

const postView = ({ state, resources, found }: PaneQuery) => {
  if (state === "loading") return LOADING_ONE;
  if (state === "error") return FAILED;

  return view(found === undefined ? undefined : storyPost({ card: found.card, resources }));
};

const decisionView = ({ state, found, args }: PaneQuery) => {
  if (state === "loading") return LOADING_ONE;
  if (state === "error") return FAILED;

  const decision = found?.card.post.currentDecision;
  const decisionId = Option.getOrUndefined(decodeStoryArgs(args))?.decisionId;

  return view(
    decision !== undefined && decision.id === decisionId
      ? { ...decision, post: { currentDecisionId: decision.id } }
      : undefined,
  );
};

const decisionEventView = ({ found, args }: PaneQuery) => {
  const decisionId = Option.getOrUndefined(decodeStoryArgs(args))?.decisionId;

  return view(
    (found === undefined ? [] : storyEvents(found.spec)).find(
      (event) => "decisionId" in event && event.decisionId === decisionId,
    ),
  );
};

const PANE_VIEWS: Readonly<Record<string, (query: PaneQuery) => StoryZeroView>> = {
  "circleChat.paneDecisionEvent": decisionEventView,
  "circleChat.card": cardView,
  "decisions.byId": decisionView,
  "circleChat.paneEvents": eventsView,
  "circleChat.paneEvent": eventView,
  "posts.thisPost": postView,
};

export const paneViewFor =
  ({ state, resources = 0, cards }: PaneViewOptions): StoryViewFor =>
  (queryName, args) => {
    const decoded = Option.getOrUndefined(decodeStoryArgs(args));
    const query = {
      state,
      resources,
      found: cards.get(decoded?.postId ?? ""),
      rowKey: decoded?.rowKey,
      args,
    };
    const name = queryName ?? "";

    return PANE_VIEWS[name]?.(query) ?? SHARED_VIEWS[name]?.(args) ?? view(undefined);
  };
