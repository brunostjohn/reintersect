import type { ProactiveCard } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Array, Duration, Effect, Option } from "effect";
import { StuckEvidence } from "./types.ts";

export const PROACTIVE_STUCK_IDLE = Duration.days(1);

export interface LoadStuckEvidenceOptions {
  readonly card: ProactiveCard;
  readonly nowMs: number;
}

const agreedEvidence = (card: ProactiveCard) =>
  Option.map(
    Option.filter(Option.fromNullable(card.agreedAtMs), () => !card.decided),
    (sinceMs) =>
      StuckEvidence.Agreed({
        sinceMs,
        messageId: Option.fromNullable(card.agreedMessageId),
        statement: Option.fromNullable(card.agreedStatement),
      }),
  );

const waitingEvidence = Effect.fn("circleChat.proactive.stuck.waiting")(function* (
  card: ProactiveCard,
) {
  const db = yield* PrismaService;

  const waiting = yield* db.conversationMember.findMany({
    where: { postId: card.postId, waitingOn: true, waitingSince: { not: null } },
    orderBy: [{ waitingSince: "asc" }, { id: "asc" }],
    select: { memberId: true, waitingSince: true },
  });

  return Option.map(
    Option.flatMap(Array.head(waiting), ({ waitingSince }) => Option.fromNullable(waitingSince)),
    (since) =>
      StuckEvidence.Waiting({
        sinceMs: since.getTime(),
        memberIds: Array.map(waiting, ({ memberId }) => memberId),
      }),
  );
});

export const loadStuckEvidence = Effect.fn("circleChat.proactive.stuck")(function* ({
  card,
  nowMs,
}: LoadStuckEvidenceOptions) {
  const idle = card.lastMessageAtMs <= nowMs - Duration.toMillis(PROACTIVE_STUCK_IDLE);

  if (!idle) return Option.none<StuckEvidence>();
  if (card.phase === "agreed") return agreedEvidence(card);
  if (card.phase === "waiting") return yield* waitingEvidence(card);

  return Option.none<StuckEvidence>();
});
