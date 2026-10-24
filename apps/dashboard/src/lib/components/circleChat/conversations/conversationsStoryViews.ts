// i18n-ignore-file: storybook fixtures
import type { StoryZeroView } from "$lib/components/agents/storyZero";
import type { StoryCard } from "$lib/components/circleChat/pane/paneStoryFixtures";
import type { StoryViewFor } from "$lib/components/circleChat/pane/paneStoryViews";
import { Array, Option, Order, Schema } from "effect";
import {
  BACKEND_SPECS,
  PLATFORM_SPECS,
  STORY_NOW,
  STORY_VIEWER,
  WAITING_ON_YOU,
} from "$lib/components/circleChat/pane/paneStorySpecs";
import {
  circleRow,
  FAILED,
  LOADING_MANY,
  paneViewFor,
  statusRows,
  storyCards,
  view,
} from "$lib/components/circleChat/pane/paneStoryViews";
import { postIdOf } from "$lib/story/chatPlayground/chatRowFixtures";
import { teamHeadFixture } from "$lib/story/turnStateFixtures";
import { type ConversationsStoryUnengaged, unengagedStoryCards } from "./unengagedStoryCards";

export type ConversationsStoryState = "populated" | "loading" | "error" | "empty";

interface ConversationsViewOptions {
  readonly state: ConversationsStoryState;
  readonly count: number;
  readonly longStatus: boolean;
  readonly crowd?: boolean;
  readonly unengaged?: ConversationsStoryUnengaged;
  readonly lineHidden?: boolean;
}

export const STORY_LONG_STATUS_ID = "cs-in-review";

export const STORY_HIDDEN_LINE_ID = postIdOf(WAITING_ON_YOU.key);

export const STORY_LONG_STATUS_LABEL =
  "In review with the customer's security team and their outside auditors";

const STORY_CARDS = storyCards([...BACKEND_SPECS, ...PLATFORM_SPECS]);

const WEEK_MS = 7 * 86_400_000;

const BASE_CARDS = Array.map(Array.fromIterable(STORY_CARDS.values()), ({ card }) => card);

const weeksEarlier =
  (weeks: number) =>
  (card: StoryCard): StoryCard => ({
    ...card,
    id: `${card.id}-w${weeks}`,
    lastMessageAt: card.lastMessageAt - weeks * WEEK_MS,
  });

const storyCardsFor = (count: number) =>
  count <= BASE_CARDS.length
    ? BASE_CARDS
    : Array.take(
        Array.appendAll(
          BASE_CARDS,
          Array.flatMap(Array.range(1, Math.ceil(count / BASE_CARDS.length)), (weeks) =>
            Array.map(BASE_CARDS, weeksEarlier(weeks)),
          ),
        ),
        count,
      );

const ConversationsArgs = Schema.Struct({
  postId: Schema.optional(Schema.String),
  tab: Schema.optional(Schema.String),
  since: Schema.optional(Schema.Number),
  phases: Schema.optional(Schema.Array(Schema.String)),
  circleStatusIds: Schema.optional(Schema.Array(Schema.String)),
  participant: Schema.optional(Schema.String),
  search: Schema.optional(Schema.String),
});

type ConversationsArgsType = typeof ConversationsArgs.Type;

const decodeConversationsArgs = Schema.decodeUnknownOption(ConversationsArgs);

const byLastMessage = Order.mapInput(Order.number, (card: StoryCard) => card.lastMessageAt);

const inTab = (card: StoryCard, { tab, since = 0 }: ConversationsArgsType) => {
  if (tab === "needsMe") {
    return (
      Array.some(card.members, (member) => member.waitingOn && member.memberId === STORY_VIEWER) ||
      Array.some(card.post.subscribers ?? [], (subscriber) => subscriber.hasUnreadActivity)
    );
  }
  if (tab === "agentWorking") return card.agentWorking;
  if (tab === "doneSince") return card.phase === "done" && card.phaseChangedAt >= since;

  return true;
};

const matches = (card: StoryCard, args: ConversationsArgsType) => {
  const search = args.search?.toLocaleLowerCase();

  return (
    inTab(card, args) &&
    (args.phases === undefined || args.phases.includes(card.phase)) &&
    (args.circleStatusIds === undefined ||
      args.circleStatusIds.includes(card.circleStatusId ?? "")) &&
    (args.participant === undefined ||
      Array.some(
        card.members,
        (member) => member.participant && member.memberId === args.participant,
      )) &&
    (search === undefined ||
      `${card.titleText} ${card.whereStands ?? ""}`.toLocaleLowerCase().includes(search))
  );
};

const conversations = (cards: ReadonlyArray<StoryCard>, args: unknown) =>
  Option.match(decodeConversationsArgs(args), {
    onNone: () => [],
    onSome: (decoded) =>
      Array.sort(
        Array.filter(cards, (card) => matches(card, decoded)),
        byLastMessage,
      ),
  });

const paneViews = paneViewFor({ state: "ready", cards: STORY_CARDS });

interface ListViewOptions {
  readonly state: ConversationsStoryState;
  readonly cards: ReadonlyArray<StoryCard>;
  readonly args: unknown;
}

const listView = ({ state, cards, args }: ListViewOptions) => {
  if (state === "loading") return LOADING_MANY;
  if (state === "error") return { ...FAILED, current: [] };

  return view(state === "empty" ? [] : conversations(cards, args));
};

const conversationView = (cards: ReadonlyArray<StoryCard>, args: unknown) => {
  const postId = Option.getOrUndefined(decodeConversationsArgs(args))?.postId;

  return view(cards.find((card) => card.id === postId));
};

const withUnreadActivity = (card: StoryCard, index: number): StoryCard => ({
  ...card,
  post: {
    ...card.post,
    subscribers: index % 5 === 0 ? [{ hasUnreadActivity: true }] : (card.post.subscribers ?? []),
  },
});

const withLongStatus = (card: StoryCard): StoryCard =>
  card.circleStatus?.id === STORY_LONG_STATUS_ID
    ? { ...card, circleStatus: { ...card.circleStatus, label: STORY_LONG_STATUS_LABEL } }
    : card;

const LONG_STATUS_ROWS = Array.map(statusRows, (row) =>
  row.id === STORY_LONG_STATUS_ID ? { ...row, label: STORY_LONG_STATUS_LABEL } : row,
);

const withHiddenLine = (card: StoryCard): StoryCard =>
  card.id === STORY_HIDDEN_LINE_ID ? { ...card, lineShown: false } : card;

const storyCardsWith = (options: ConversationsViewOptions) => {
  const unengaged = options.unengaged ?? "none";
  const cards = Array.map(
    [
      ...(unengaged === "only" ? [] : storyCardsFor(options.count)),
      ...unengagedStoryCards(unengaged),
    ],
    withUnreadActivity,
  );
  const lines = options.lineHidden === true ? Array.map(cards, withHiddenLine) : cards;

  return options.longStatus ? Array.map(lines, withLongStatus) : lines;
};

const CROWD_MEMBERS = Array.makeBy(500, (index) => ({
  id: `team-member-crowd-${index}`,
  memberId: `member-crowd-${index}`,
  lastVisitedAt: STORY_NOW - index * 3_600_000,
  member: {
    id: `member-crowd-${index}`,
    user: {
      id: `user-crowd-${index}`,
      name: `Teammate ${index + 1}`,
      firstName: "Teammate",
      lastName: `${index + 1}`,
      image: null,
    },
  },
}));

const STORY_SHOWN_MEMBERS = 12;

const MemberArgs = Schema.Struct({
  search: Schema.optional(Schema.String),
  memberId: Schema.optional(Schema.String),
  limit: Schema.optional(Schema.Number),
});

const decodeMemberArgs = Schema.decodeUnknownOption(MemberArgs);

type StoryCircleMember = (typeof circleRow.teamMembers)[number] | (typeof CROWD_MEMBERS)[number];

const circleMembers = (crowd: boolean): ReadonlyArray<StoryCircleMember> =>
  crowd ? [...circleRow.teamMembers, ...CROWD_MEMBERS] : circleRow.teamMembers;

const circleView = (state: ConversationsStoryState, crowd: boolean) =>
  view({
    ...circleRow,
    ...(state === "empty" ? teamHeadFixture({ id: circleRow.id, postCount: 0 }) : {}),
    teamMembers: Array.take(circleMembers(crowd), STORY_SHOWN_MEMBERS),
  });

const matchesSearch = (member: StoryCircleMember, search: string) => {
  const name = (member.member.user?.name ?? "").toLocaleLowerCase();

  return Array.every(search.toLocaleLowerCase().split(/\s+/).filter(Boolean), (term) =>
    name.includes(term),
  );
};

const memberSearchView = (crowd: boolean, args: unknown) => {
  const decoded = Option.getOrUndefined(decodeMemberArgs(args));
  const others = Array.filter(circleMembers(crowd), ({ memberId }) => memberId !== STORY_VIEWER);
  const matched = Array.filter(others, (member) => matchesSearch(member, decoded?.search ?? ""));

  return view(Array.take(matched, decoded?.limit ?? matched.length));
};

const memberRowView = (crowd: boolean, args: unknown) => {
  const memberId = Option.getOrUndefined(decodeMemberArgs(args))?.memberId;

  return view(circleMembers(crowd).find((member) => member.memberId === memberId));
};

export const conversationsViewFor = (options: ConversationsViewOptions): StoryViewFor => {
  const { state, longStatus, crowd = false } = options;
  const cards = storyCardsWith(options);
  const lists = new Map<string, StoryZeroView>();

  const listFor = (args: unknown) => {
    const key = JSON.stringify(args);
    const cached = lists.get(key);

    if (cached !== undefined) return cached;

    const built = listView({ state, cards, args });

    lists.set(key, built);

    return built;
  };

  return (queryName, args) => {
    if (queryName === "circleChat.conversationView") return listFor(args);
    if (queryName === "circleChat.conversation") return conversationView(cards, args);
    if (queryName === "circles.thisCircle") return circleView(state, crowd);
    if (queryName === "circles.memberPage") return memberSearchView(crowd, args);
    if (queryName === "circles.memberRow") return memberRowView(crowd, args);
    if (queryName === "circleChat.statuses" && longStatus) return view(LONG_STATUS_ROWS);

    return paneViews(queryName, args);
  };
};
