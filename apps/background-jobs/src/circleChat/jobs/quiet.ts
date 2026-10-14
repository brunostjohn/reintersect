import type { Prisma } from "@reintersect/database";
import type { CircleScope } from "#circleChat/types";
import { QUIET_AFTER } from "@reintersect/chat-structuring/status";
import { PrismaService } from "@reintersect/database";
import { Array, Duration, Effect, Option } from "effect";
import { captureCardOutcomes } from "#circleChat/cards/analytics";
import { applyCardChanges } from "#circleChat/cards/apply";
import { loadCardState } from "#circleChat/cards/load";
import { statusCauseOf } from "#circleChat/cards/provenance";
import { machinePhaseChange, statusChangeFor } from "#circleChat/cards/status";
import { structuringSettings } from "#circleChat/config";
import { openCircles } from "#circleChat/place/circle";
import { SWEEP_JOB } from "./windows.ts";

const QUIET_SWEEP_LIMIT = 100;

interface QuietConversationOptions {
  readonly circle: CircleScope;
  readonly postId: string;
  readonly atMs: number;
}

const quietConversation = Effect.fn("circleChat.sweep.quietConversation")(function* ({
  circle,
  postId,
  atMs,
}: QuietConversationOptions) {
  const state = yield* loadCardState({ teamId: circle.teamId, postId });
  const change = Option.flatMap(state, (current) =>
    statusChangeFor(current, { _tag: "Sweep", atMs }),
  );

  if (Option.isNone(change)) return false;

  const phaseChange = machinePhaseChange({
    postId,
    change: change.value,
    cause: statusCauseOf({ change: change.value, inferenceCause: "rules" }),
    provenance: Option.none(),
    evidenceAtMs: atMs,
    circleStatusId: Option.none(),
    why: Option.none(),
    whyMessageId: Option.none(),
    evidenceMessageIds: [],
  });
  const applied = yield* applyCardChanges({
    circle,
    requestKey: `${SWEEP_JOB}-quiet-${postId}-${atMs}`,
    authors: [],
    cardUpdates: [],
    phaseChange: Option.some(phaseChange),
  });

  yield* captureCardOutcomes({
    circle,
    member: applied.ctx,
    postId,
    agreementSource: "chat",
    statusChange: Option.liftPredicate(
      {
        from: change.value.from,
        to: change.value.to,
        cause: phaseChange.cause,
        changeId: phaseChange.changeId,
        waitingOnRoom: false,
        latencyMs: Option.none(),
      },
      () => applied.phaseChanged,
    ),
    agreement: Option.none(),
    trigger: Option.none(),
    agreementLatencyMs: Option.none(),
  });

  return applied.phaseChanged;
});

export const sweepQuietConversations = Effect.fn("circleChat.sweep.quiet")(function* (
  nowMs: number,
) {
  const db = yield* PrismaService;
  const settings = yield* structuringSettings;

  if (settings.visibility === "shadow") return 0;

  const idle = {
    team: { kind: "chat" },
    lastMessageAt: { lt: new Date(nowMs - Duration.toMillis(QUIET_AFTER)) },
    phase: { notIn: ["doing", "quiet"] },
    post: { mergedIntoPostId: null },
  } satisfies Prisma.ConversationCardWhereInput;
  const circles = yield* db.conversationCard.findMany({
    where: idle,
    distinct: ["teamId"],
    select: { teamId: true },
  });
  const open = yield* openCircles(Array.map(circles, ({ teamId }) => teamId));

  if (!Array.isNonEmptyReadonlyArray(open)) return 0;

  const cards = yield* db.conversationCard.findMany({
    where: { ...idle, teamId: { in: Array.map(open, ({ teamId }) => teamId) } },
    select: { id: true, teamId: true, team: { select: { orgId: true } } },
    orderBy: { lastMessageAt: "asc" },
    take: QUIET_SWEEP_LIMIT,
  });
  const quieted = yield* Effect.forEach(cards, ({ id, teamId, team }) =>
    quietConversation({
      circle: { teamId, organizationId: team.orgId, kind: "chat" },
      postId: id,
      atMs: nowMs,
    }),
  );

  return Array.filter(quieted, (changed) => changed).length;
});
