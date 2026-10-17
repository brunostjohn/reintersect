import type { SessionCtx } from "@reintersect/zero/helpers";
import { clampSortPath, createUlid } from "@reintersect/database/ulid";
import { TransactionService } from "@reintersect/effect/clientServices";
import { builder } from "@reintersect/zero";
import { isUnconnectedCircle, teamHead } from "@reintersect/zero/helpers";
import { insertStreamEntry } from "@reintersect/zero/mutations";
import { Clock, Effect } from "effect";
import { circleChatEnabled } from "#circleChat/flag";

export interface ChatCallEntryOptions {
  readonly ctx: SessionCtx;
  readonly teamId: string;
  readonly postId: string;
  readonly callId: string;
}

export const insertChatCallEntry = Effect.fn("circleChat.insertCallEntry")(function* ({
  ctx,
  teamId,
  postId,
  callId,
}: ChatCallEntryOptions) {
  const tx = yield* TransactionService;

  const enabled = yield* circleChatEnabled({ orgId: ctx.orgId, userId: ctx.userId });

  if (!enabled) return;

  const [team, card, call, entry] = yield* Effect.all([
    tx.run(builder.team.where("id", "=", teamId).related("connectPeer").related("head").one()),
    tx.run(builder.conversationCard.where("id", "=", postId).where("teamId", "=", teamId).one()),
    tx.run(builder.call.where("id", "=", callId).where("postId", "=", postId).one()),
    tx.run(builder.circleStreamEntry.where("callId", "=", callId).one()),
  ]);
  const chatConversation =
    team !== undefined && team.kind === "chat" && isUnconnectedCircle(team) && card !== undefined;

  if (!chatConversation || call === undefined || entry !== undefined) return;

  const now = yield* Clock.currentTimeMillis;

  yield* insertStreamEntry({
    id: clampSortPath({
      candidate: createUlid(now),
      lastSortPath: teamHead(team).latestStreamEntryId,
      nowMs: now,
    }),
    teamId,
    kind: "call",
    callId,
    createdAt: now,
  });
});
