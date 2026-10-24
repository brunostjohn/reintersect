import type { ActorIdentitySource } from "@reintersect/effect/utils";
import type { AgentMessageInput, AgentMessageReaction } from "./types.ts";
import { ACTOR_IDENTITY_SELECT, PrismaService } from "@reintersect/database";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { decodeTextAnchor } from "@reintersect/tiptap/isomorphic";
import { Array, Effect, Either, HashMap, Option, pipe, Record, String } from "effect";
import { actorLabel, briefText, personLabel } from "#ai/execute/text";
import { CIRCLE_AGENT_REACTOR_LABEL } from "#circleAgent/threadReactions";
import {
  aggregateReactions,
  reactionKeyToShortcode,
  resolveReactionEmoji,
} from "#emoji/reactionSignals";

const ANCHOR_MAX_CHARS = 120;

const ELLIPSIS = "…";

interface ReactionEvent {
  readonly messageId: string;
  readonly key: string;
  readonly reactorId: string;
  readonly name: string;
  readonly anchor: Option.Option<string>;
  readonly createdAt: Date;
}

interface MemberReactor {
  readonly member: {
    readonly id: string;
    readonly user: { readonly firstName: string | null; readonly lastName: string | null };
  };
}

interface ActorReaction {
  readonly emoji: string;
  readonly anchor: unknown;
  readonly actor: ActorIdentitySource | null;
  readonly createdAt: Date;
  readonly createdByTeamMember: MemberReactor | null;
}

const REACTOR_SELECT = {
  select: {
    member: { select: { id: true, user: { select: { firstName: true, lastName: true } } } },
  },
} as const;

const anchorText = (anchor: unknown) =>
  pipe(
    Either.getRight(decodeTextAnchor(anchor)),
    Option.map(({ exact }) => String.trim(briefText(exact).replaceAll(/\s+/gu, " "))),
    Option.filter(String.isNonEmpty),
    Option.map((exact) =>
      exact.length > ANCHOR_MAX_CHARS
        ? `${String.trimEnd(exact.slice(0, ANCHOR_MAX_CHARS - ELLIPSIS.length))}${ELLIPSIS}`
        : exact,
    ),
  );

const actorReactor = (actor: ActorIdentitySource) =>
  actor.id === CIRCLE_AGENT_ACTOR_ID
    ? { reactorId: CIRCLE_AGENT_ACTOR_ID, name: CIRCLE_AGENT_REACTOR_LABEL }
    : { reactorId: actor.member?.id ?? actor.id, name: actorLabel(actor) };

const actorEvent = (messageId: string, row: ActorReaction) =>
  pipe(
    Option.fromNullable(row.createdByTeamMember?.member),
    Option.map(({ id, user }) => ({ reactorId: id, name: personLabel(user) })),
    Option.orElse(() => Option.map(Option.fromNullable(row.actor), actorReactor)),
    Option.map(
      (reactor): ReactionEvent => ({
        ...reactor,
        messageId,
        key: row.emoji,
        anchor: anchorText(row.anchor),
        createdAt: row.createdAt,
      }),
    ),
  );

const idsOf = (rows: ReadonlyArray<AgentMessageInput>, origin: AgentMessageInput["origin"]) =>
  pipe(
    Array.filter(rows, (row) => row.origin === origin),
    Array.map(({ id }) => id),
  );

const loadReactionEvents = Effect.fn("ai.agentMessages.reactionEvents")(function* (
  rows: ReadonlyArray<AgentMessageInput>,
) {
  const db = yield* PrismaService;

  const replyIds = idsOf(rows, "reply");
  const postIds = idsOf(rows, "post");
  const directIds = idsOf(rows, "direct");
  const order = [{ createdAt: "asc" as const }, { id: "asc" as const }];
  const replies = Effect.if(Array.isNonEmptyReadonlyArray(replyIds), {
    onTrue: () =>
      db.teamMessageBoardPostCommentReaction.findMany({
        where: { commentId: { in: replyIds } },
        orderBy: order,
        select: {
          commentId: true,
          emoji: true,
          anchor: true,
          actor: { select: ACTOR_IDENTITY_SELECT },
          createdAt: true,
          createdByTeamMember: REACTOR_SELECT,
        },
      }),
    onFalse: () => Effect.succeed([]),
  });
  const posts = Effect.if(Array.isNonEmptyReadonlyArray(postIds), {
    onTrue: () =>
      db.teamMessageBoardPostReaction.findMany({
        where: { postId: { in: postIds } },
        orderBy: order,
        select: {
          postId: true,
          emoji: true,
          anchor: true,
          actor: { select: ACTOR_IDENTITY_SELECT },
          createdAt: true,
          createdByTeamMember: REACTOR_SELECT,
        },
      }),
    onFalse: () => Effect.succeed([]),
  });
  const members = Effect.if(Array.isNonEmptyReadonlyArray(directIds), {
    onTrue: () =>
      db.memberChatMessageReaction.findMany({
        where: { messageId: { in: directIds } },
        orderBy: order,
        select: {
          messageId: true,
          emoji: true,
          memberId: true,
          createdAt: true,
          member: { select: { user: { select: { firstName: true, lastName: true } } } },
        },
      }),
    onFalse: () => Effect.succeed([]),
  });
  const agent = Effect.if(Array.isNonEmptyReadonlyArray(directIds), {
    onTrue: () =>
      db.dmAgentReaction.findMany({
        where: { messageId: { in: directIds } },
        orderBy: order,
        select: { messageId: true, emoji: true, createdAt: true },
      }),
    onFalse: () => Effect.succeed([]),
  });
  const [replyRows, postRows, memberRows, agentRows] = yield* Effect.all(
    [replies, posts, members, agent],
    { concurrency: 4 },
  );

  return [
    ...Array.filterMap(replyRows, (row) => actorEvent(row.commentId, row)),
    ...Array.filterMap(postRows, (row) => actorEvent(row.postId, row)),
    ...Array.map(
      memberRows,
      (row): ReactionEvent => ({
        messageId: row.messageId,
        key: row.emoji,
        reactorId: row.memberId,
        name: personLabel(row.member.user),
        anchor: Option.none(),
        createdAt: row.createdAt,
      }),
    ),
    ...Array.map(
      agentRows,
      (row): ReactionEvent => ({
        messageId: row.messageId,
        key: row.emoji,
        reactorId: CIRCLE_AGENT_ACTOR_ID,
        name: CIRCLE_AGENT_REACTOR_LABEL,
        anchor: Option.none(),
        createdAt: row.createdAt,
      }),
    ),
  ];
});

interface GroupReactionsOptions {
  readonly events: ReadonlyArray<ReactionEvent>;
  readonly anchor: Option.Option<string>;
  readonly emojiFor: (key: string) => Option.Option<string>;
}

const groupReactions = ({ events, anchor, emojiFor }: GroupReactionsOptions) => {
  const names = new Map(Array.map(events, ({ reactorId, name }) => [reactorId, name] as const));

  return Array.map(
    aggregateReactions(
      Array.map(events, ({ key, reactorId, createdAt }) => ({
        key,
        memberId: reactorId,
        createdAt,
      })),
      emojiFor,
    ),
    ({ emoji, count, memberIds }): AgentMessageReaction => ({
      label: Option.match(anchor, {
        onNone: () => emoji,
        onSome: (exact) => `"${exact}" ↦ ${emoji}`,
      }),
      emoji,
      anchor,
      count,
      names: Array.map(memberIds, (memberId) => names.get(memberId) ?? ""),
      fromPeople: Array.some(memberIds, (memberId) => memberId !== CIRCLE_AGENT_ACTOR_ID),
    }),
  );
};

const messageReactions = (
  events: ReadonlyArray<ReactionEvent>,
  emojiFor: (key: string) => Option.Option<string>,
) => {
  const [plain, anchored] = Array.partition(events, ({ anchor }) => Option.isSome(anchor));

  return [
    ...groupReactions({ events: plain, anchor: Option.none(), emojiFor }),
    ...pipe(
      Array.groupBy(anchored, ({ anchor }) => Option.getOrElse(anchor, () => "")),
      Record.toEntries,
      Array.flatMap(([exact, group]) =>
        groupReactions({ events: group, anchor: Option.some(exact), emojiFor }),
      ),
    ),
  ];
};

interface LoadMessageReactionsOptions {
  readonly rows: ReadonlyArray<AgentMessageInput>;
  readonly orgId: Option.Option<string>;
}

export const loadMessageReactions = Effect.fn("ai.agentMessages.reactions")(function* ({
  rows,
  orgId,
}: LoadMessageReactionsOptions) {
  const events = yield* loadReactionEvents(rows);
  const namesById = yield* Option.match(orgId, {
    onNone: () => Effect.succeed(new Map<string, string>()),
    onSome: (org) =>
      resolveReactionEmoji({ orgId: org, keys: Array.map(events, ({ key }) => key) }),
  });
  const emojiFor = (key: string) => reactionKeyToShortcode(key, namesById);

  return pipe(
    Array.groupBy(events, ({ messageId }) => messageId),
    Record.map((group) => messageReactions(group, emojiFor)),
    Record.toEntries,
    HashMap.fromIterable,
  );
});
