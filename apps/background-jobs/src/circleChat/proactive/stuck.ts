import type { ProactiveCard, ProactiveContext } from "./types.ts";
import { m } from "@reintersect/copy/messages";
import { PrismaService } from "@reintersect/database";
import { Array, Duration, Effect, Option, pipe } from "effect";
import { loadPeople } from "#circleChat/load/people";
import { ruleCheck, silent, speak } from "./check.ts";
import { PROACTIVE_STUCK_AFTER, PROACTIVE_STUCK_IDLE } from "./config.ts";

export type StuckLoop = "agreed" | "waiting";

export interface StuckLoopOptions {
  readonly card: ProactiveCard;
  readonly waitingSinceMs: Option.Option<number>;
  readonly nowMs: number;
}

export const stuckLoop = ({ card, waitingSinceMs, nowMs }: StuckLoopOptions) => {
  const stale = (atMs: number) => atMs <= nowMs - Duration.toMillis(PROACTIVE_STUCK_AFTER);
  const idle = card.lastMessageAtMs <= nowMs - Duration.toMillis(PROACTIVE_STUCK_IDLE);

  if (!idle) return Option.none<StuckLoop>();
  if (
    card.phase === "agreed" &&
    !card.decided &&
    Option.exists(Option.fromNullable(card.agreedAtMs), stale)
  ) {
    return Option.some<StuckLoop>("agreed");
  }
  if (card.phase === "waiting" && Option.exists(waitingSinceMs, stale)) {
    return Option.some<StuckLoop>("waiting");
  }

  return Option.none<StuckLoop>();
};

export const checkStuck = Effect.fn("circleChat.proactive.stuck")(function* (
  context: ProactiveContext,
) {
  const db = yield* PrismaService;

  const waiting = yield* db.conversationMember.findMany({
    where: { postId: context.card.postId, waitingOn: true, waitingSince: { not: null } },
    orderBy: [{ waitingSince: "asc" }, { id: "asc" }],
    select: { memberId: true, waitingSince: true },
  });
  const first = Array.head(waiting);
  const waitingSinceMs = pipe(
    Option.flatMap(first, ({ waitingSince }) => Option.fromNullable(waitingSince)),
    Option.map((date) => date.getTime()),
  );
  const loop = stuckLoop({ card: context.card, waitingSinceMs, nowMs: context.nowMs });
  const input = {
    phase: context.card.phase,
    phaseChangedAt: new Date(context.card.phaseChangedAtMs).toISOString(),
    agreedAt: Option.getOrNull(
      Option.map(Option.fromNullable(context.card.agreedAtMs), (ms) => new Date(ms).toISOString()),
    ),
    lastMessageAt: new Date(context.card.lastMessageAtMs).toISOString(),
    waitingSince: Option.getOrNull(Option.map(waitingSinceMs, (ms) => new Date(ms).toISOString())),
  };

  if (Option.isNone(loop)) return ruleCheck(input, silent("moving"));

  const people = yield* loadPeople({
    rows: [],
    ids: Array.map(Option.toArray(first), ({ memberId }) => memberId),
  });
  const waitedName = Option.flatMap(first, ({ memberId }) => Option.fromNullable(people[memberId]));
  const text =
    loop.value === "agreed"
      ? m.circle_chat_machine_proactive_stuck_agreed()
      : Option.match(waitedName, {
          onNone: () => m.circle_chat_machine_proactive_stuck_waiting_unnamed(),
          onSome: (name) => m.circle_chat_machine_proactive_stuck_waiting({ name }),
        });

  return ruleCheck(
    input,
    speak({
      text,
      decisionId: Option.none(),
      relatedPostId: Option.none(),
      citations: Option.toArray(
        Option.filter(
          Option.fromNullable(context.card.agreedMessageId),
          () => loop.value === "agreed",
        ),
      ),
      keys: [],
    }),
  );
});
