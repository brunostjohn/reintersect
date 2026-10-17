// i18n-ignore-file: storybook playground
import type { StoryZeroView } from "$lib/components/agents/storyZero";
import type { CardDetailSource } from "$lib/components/circleChat/rowSources";
import type { FakeStreamRow } from "./chatRowFixtures";
import type { Projection } from "./projection";
import { Array, Option, Order, Schema } from "effect";
import { COMPLETE } from "$lib/components/agents/storyZero";
import { readStateFixture, teamHeadFixture } from "$lib/story/turnStateFixtures";
import { memberIdOf, PLAYGROUND_TEAM_ID, PLAYGROUND_TEAM_SLUG } from "./chatRowFixtures";

export interface ViewSource {
  readonly projection: Projection;
  readonly viewer: string;
  readonly circleName: string;
  readonly readThrough: string | null;
}

const PageArgs = Schema.Struct({
  dir: Schema.optional(Schema.Literal("forward", "backward")),
  limit: Schema.optional(Schema.Number),
  inclusive: Schema.optional(Schema.Boolean),
  start: Schema.optional(
    Schema.NullOr(Schema.Struct({ id: Schema.optional(Schema.NullOr(Schema.String)) })),
  ),
});

const QueryArgs = Schema.Struct({
  key: Schema.optional(Schema.String),
  postId: Schema.optional(Schema.String),
  tab: Schema.optional(Schema.String),
  since: Schema.optional(Schema.Number),
});

const decodePage = Schema.decodeUnknownOption(PageArgs);

const decodeQuery = Schema.decodeUnknownOption(QueryArgs);

const byLastMessage = Order.mapInput(
  Order.number,
  ({ lastMessageAt }: CardDetailSource) => lastMessageAt,
);

const byPhaseChange = Order.mapInput(
  Order.number,
  ({ phaseChangedAt }: CardDetailSource) => phaseChangedAt,
);

const view = (current: unknown): StoryZeroView => ({ current, details: COMPLETE });

const page = <A extends { readonly id: string }>(rows: ReadonlyArray<A>, args: unknown) => {
  const options = Option.getOrUndefined(decodePage(args));
  const ordered = options?.dir === "backward" ? Array.reverse(rows) : rows;
  const startId = options?.start?.id ?? null;
  const at = startId === null ? -1 : ordered.findIndex((row) => row.id === startId);
  const from = at === -1 ? 0 : at + (options?.inclusive ? 0 : 1);

  return ordered.slice(from, from + (options?.limit ?? ordered.length));
};

const paneEvents = (stream: ReadonlyArray<FakeStreamRow>, postId: string) =>
  Array.filterMap(stream, (entry) =>
    entry.message?.postId === postId
      ? Option.some({
          id: `event-${entry.message.id}`,
          kind: "reply",
          rootPostId: postId,
          sortPath: entry.id,
          reply: { ...entry.message, streamEntry: { id: entry.id } },
        })
      : Option.none(),
  );

const conversations = (source: ViewSource, tab: string | undefined, since: number) => {
  const viewerMember = memberIdOf(source.viewer);
  const cards = Array.sort(source.projection.cards, byLastMessage);

  if (tab === "needsMe") {
    return Array.filter(cards, (card) =>
      Array.some(card.members, (member) => member.waitingOn && member.memberId === viewerMember),
    );
  }
  if (tab === "doneSince") {
    return Array.filter(cards, (card) => card.phase === "done" && card.phaseChangedAt >= since);
  }
  if (tab === "agentWorking") return [];

  return cards;
};

const circleRow = (source: ViewSource) => ({
  id: PLAYGROUND_TEAM_ID,
  slug: PLAYGROUND_TEAM_SLUG,
  name: source.circleName,
  emoji: "🚀",
  kind: "chat",
});

export const viewFor = (source: ViewSource) => (queryName: string | undefined, args: unknown) => {
  const { stream, cards, relatedCards, nudges } = source.projection;
  const query = Option.getOrUndefined(decodeQuery(args));

  switch (queryName) {
    case "circleChat.stream":
      return view(page(stream, args));
    case "circleChat.streamEntry":
      return view(
        stream.find((entry) => entry.id === query?.key || entry.messageId === query?.key),
      );
    case "circleChat.paneEvents":
      return view(page(paneEvents(stream, query?.postId ?? ""), args));
    case "circleChat.card":
    case "circleChat.streamCard":
      return view(cards.find((card) => card.id === query?.postId));
    case "circleChat.relatedCard":
      return view(relatedCards.find((card) => card.id === query?.postId));
    case "circleChat.conversations":
      return view(page(conversations(source, query?.tab, query?.since ?? 0), args));
    case "circleChat.board":
      return view(
        Array.reverse(
          Array.sort(
            Array.filter(cards, (card) => card.phase !== "quiet"),
            byLastMessage,
          ),
        ),
      );
    case "circleChat.catchUp":
      return view(
        Array.reverse(
          Array.sort(
            Array.filter(cards, (card) => card.phaseChangedAt > (query?.since ?? 0)),
            byPhaseChange,
          ),
        ),
      );
    case "circleChat.agreedNudges":
      return view(nudges);
    case "circleChat.statuses":
    case "circleChat.files":
      return view([]);
    case "circleChat.membership":
      return view({
        id: `team-member-${source.viewer}`,
        teamId: PLAYGROUND_TEAM_ID,
        memberId: memberIdOf(source.viewer),
        ...readStateFixture({
          id: `team-member-${source.viewer}`,
          chatReadEntryId: source.readThrough,
        }),
        chatNotificationMode: "conversations",
        team: {
          ...circleRow(source),
          ...teamHeadFixture({
            id: PLAYGROUND_TEAM_ID,
            latestStreamEntryId: stream.at(-1)?.id ?? null,
          }),
        },
      });
    case "circles.thisCircle":
      return view(circleRow(source));
    default:
      return view(undefined);
  }
};
