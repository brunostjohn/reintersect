import type { JSONContent } from "@tiptap/core";
import type { UsableCustomEmoji } from "#emoji/usableCustomEmoji";
import type { CircleAgentEmoji, CircleAgentUsableEmoji } from "./contextTypes";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option } from "effect";
import { agentDocToMarkdown } from "#ai/agentDocToMarkdown";
import { LIST_EMOJIS_LIMIT } from "#ai/tools/listEmojis";
import { collectShortcodes } from "#emoji/customEmojiLegend";
import { customEmojiLegendForTexts } from "#emoji/legendForTexts";
import { resolveUsableCustomEmoji } from "#emoji/usableCustomEmoji";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";
import { countEmoji } from "#voice/check";

export const CIRCLE_AGENT_EMOJI_CAP = 2;

export const CIRCLE_AGENT_EMOJI_PALETTE_LIMIT = 40;

export const CIRCLE_AGENT_EMOJI_SIGNAL_REPLIES = 100;

interface RoomUsesEmojiOptions {
  readonly texts: ReadonlyArray<string>;
  readonly reactionCount: number;
}

export const roomUsesEmoji = ({ texts, reactionCount }: RoomUsesEmojiOptions) =>
  reactionCount > 0 || Array.some(texts, (text) => countEmoji(text) > 0);

interface LoadCircleAgentEmojiOptions {
  readonly orgId: string;
  readonly circleId: string;
  readonly postId: string;
  readonly texts: ReadonlyArray<string>;
  readonly reactions: ReadonlyArray<string>;
}

export interface LoadUsableEmojiOptions {
  readonly orgId: string;
  readonly circleIds: ReadonlyArray<string>;
  readonly seenNames: ReadonlyArray<string>;
}

export const loadUsableEmoji = Effect.fn("circleAgent.emoji.usable")(function* ({
  orgId,
  circleIds,
  seenNames,
}: LoadUsableEmojiOptions) {
  const seenLookup = Array.isNonEmptyReadonlyArray(seenNames)
    ? resolveUsableCustomEmoji({
        orgId,
        circleIds,
        names: seenNames,
        limit: CIRCLE_AGENT_EMOJI_PALETTE_LIMIT,
      })
    : Effect.succeed({ emoji: Array.empty<UsableCustomEmoji>(), truncated: false });
  const [seen, listed] = yield* Effect.all(
    [seenLookup, resolveUsableCustomEmoji({ orgId, circleIds, limit: LIST_EMOJIS_LIMIT })],
    { concurrency: "unbounded" },
  );

  return Array.dedupeWith(
    Array.map(
      [...seen.emoji, ...listed.emoji],
      ({ id, name, aliases, meaning }): CircleAgentUsableEmoji => ({ id, name, aliases, meaning }),
    ),
    (left: CircleAgentUsableEmoji, right: CircleAgentUsableEmoji) => left.id === right.id,
  );
});

const loadPeopleTexts = Effect.fn("circleAgent.emoji.peopleTexts")(function* (postId: string) {
  const db = yield* PrismaService;

  const [post, replies] = yield* Effect.all(
    [
      db.teamMessageBoardPost.findUnique({ where: { id: postId }, select: { content: true } }),
      db.teamMessageBoardPostComment.findMany({
        where: { ...PUBLISHED_COMMENT, postId, author: { kind: { not: "agent" } } },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: CIRCLE_AGENT_EMOJI_SIGNAL_REPLIES,
        select: { content: true },
      }),
    ],
    { concurrency: "unbounded" },
  );

  return Array.map([...Array.fromOption(Option.fromNullable(post)), ...replies], ({ content }) =>
    agentDocToMarkdown(content as JSONContent),
  );
});

export const loadCircleAgentEmoji = Effect.fn("circleAgent.loadEmoji")(function* ({
  orgId,
  circleId,
  postId,
  texts,
  reactions,
}: LoadCircleAgentEmojiOptions) {
  const db = yield* PrismaService;

  const material = [...texts, ...reactions];
  const [postReactions, peopleTexts, usable, legend] = yield* Effect.all(
    [
      db.teamMessageBoardPostReaction.count({
        where: { postId, createdByTeamMemberId: { not: null } },
      }),
      loadPeopleTexts(postId),
      loadUsableEmoji({ orgId, circleIds: [circleId], seenNames: collectShortcodes(material) }),
      customEmojiLegendForTexts({ orgId, texts: material, circleIds: [circleId] }),
    ],
    { concurrency: "unbounded" },
  );
  const inUse = roomUsesEmoji({
    texts: peopleTexts,
    reactionCount: reactions.length + postReactions,
  });

  yield* Effect.annotateCurrentSpan({
    "circle_agent.emoji_in_use": inUse,
    "circle_agent.emoji_usable": usable.length,
  });

  return { cap: inUse ? CIRCLE_AGENT_EMOJI_CAP : 0, usable, legend } satisfies CircleAgentEmoji;
});

export const NO_CIRCLE_AGENT_EMOJI: CircleAgentEmoji = { cap: 0, usable: [], legend: "" };
