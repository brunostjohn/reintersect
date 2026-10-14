import type { Context } from "effect";
import type { CircleAgentEmoji } from "#circleAgent/contextTypes";
import type { DmAgentTranscriptEntry, DmTranscriptConversation } from "./transcript.ts";
import { PrismaService } from "@reintersect/database";
import { CurrentUser } from "@reintersect/effect/services";
import { Array, Effect } from "effect";
import { agentCallsOf, callListLine, callsBetweenWhere, loadAgentCallRows } from "#ai/calls/index";
import { CIRCLE_AGENT_EMOJI_CAP, loadUsableEmoji, roomUsesEmoji } from "#circleAgent/emojiContext";
import { collectShortcodes } from "#emoji/customEmojiLegend";
import { customEmojiLegendForTexts } from "#emoji/legendForTexts";

export const DM_AGENT_CALLS_LISTED = 8;

export const DM_AGENT_EMOJI_SIGNAL_REACTIONS = 100;

export interface LoadPairCallLinesOptions {
  readonly conversation: DmTranscriptConversation;
  readonly viewer: Context.Tag.Service<typeof CurrentUser>;
}

export const loadPairCallLines = Effect.fn("dmExtras.agent.pairCalls")(function* ({
  conversation,
  viewer,
}: LoadPairCallLinesOptions) {
  const rows = yield* loadAgentCallRows({
    where: {
      organizationId: conversation.organizationId,
      status: { not: "cancelled" },
      ...callsBetweenWhere(conversation.memberIds),
    },
    take: DM_AGENT_CALLS_LISTED,
  });
  const calls = yield* agentCallsOf(rows).pipe(Effect.provideService(CurrentUser, viewer));

  yield* Effect.annotateCurrentSpan({ "dm_agent.pair_calls": calls.length });

  return Array.map(calls, callListLine);
});

export interface LoadDmAgentEmojiOptions {
  readonly conversation: DmTranscriptConversation;
  readonly circleIds: ReadonlyArray<string>;
  readonly transcript: ReadonlyArray<DmAgentTranscriptEntry>;
}

export const loadDmAgentEmoji = Effect.fn("dmExtras.agent.emoji")(function* ({
  conversation,
  circleIds,
  transcript,
}: LoadDmAgentEmojiOptions) {
  const db = yield* PrismaService;

  const orgId = conversation.organizationId;
  const reactions = yield* db.memberChatMessageReaction.findMany({
    where: {
      messageId: { in: Array.map(transcript, ({ id }) => id) },
      memberId: { in: [...conversation.memberIds] },
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: DM_AGENT_EMOJI_SIGNAL_REACTIONS,
    select: { emoji: true },
  });
  const material = [
    ...Array.map(transcript, ({ text }) => text),
    ...Array.map(reactions, ({ emoji }) => emoji),
  ];
  const [usable, legend] = yield* Effect.all(
    [
      loadUsableEmoji({ orgId, circleIds, seenNames: collectShortcodes(material) }),
      customEmojiLegendForTexts({ orgId, texts: material, circleIds }),
    ],
    { concurrency: "unbounded" },
  );
  const inUse = roomUsesEmoji({
    texts: Array.flatMap(transcript, ({ fromReintersect, text }) =>
      fromReintersect ? [] : [text],
    ),
    reactionCount: reactions.length,
  });

  yield* Effect.annotateCurrentSpan({
    "dm_agent.emoji_in_use": inUse,
    "dm_agent.emoji_usable": usable.length,
  });

  return { cap: inUse ? CIRCLE_AGENT_EMOJI_CAP : 0, usable, legend } satisfies CircleAgentEmoji;
});
