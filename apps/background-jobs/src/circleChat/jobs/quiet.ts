import type { Prisma } from "@reintersect/database";
import type { CircleScope } from "#circleChat/types";
import {
  applyStatusEvidence,
  DOING_EXPIRES_AFTER,
  OPEN_PHASES,
  QUIET_AFTER,
  QUIET_UNENGAGED_AFTER,
} from "@reintersect/chat-structuring/status";
import { PrismaService } from "@reintersect/database";
import { Array, Duration, Effect, HashMap, Option } from "effect";
import { captureCardOutcomes } from "#circleChat/cards/analytics";
import { applyCardChanges } from "#circleChat/cards/apply";
import { loadCardState } from "#circleChat/cards/load";
import { statusCauseOf } from "#circleChat/cards/provenance";
import { machinePhaseChange, statusStateOf } from "#circleChat/cards/status";
import { structuringSettings } from "#circleChat/config";
import { openCircles } from "#circleChat/place/circle";
import { LINKED_PULL_REQUEST } from "#circleChat/status/work";
import { SWEEP_JOB } from "./windows.ts";

const QUIET_SWEEP_LIMIT = 100;

const AGREED_ITEM_CAUSES = ["call_agreed", "memo_agreed"] as const;

interface SweepConversationOptions {
  readonly circle: CircleScope;
  readonly postId: string;
  readonly atMs: number;
  readonly workAtMs: ReadonlyArray<number>;
  readonly engaged: boolean;
}

const sweepConversation = Effect.fn("circleChat.sweep.conversation")(function* ({
  circle,
  postId,
  atMs,
  workAtMs,
  engaged,
}: SweepConversationOptions) {
  const state = yield* loadCardState({ teamId: circle.teamId, postId });
  const change = Option.flatMap(state, (current) => {
    const lastActivityAtMs =
      current.phase === "doing"
        ? Math.max(current.lastMessageAtMs, current.phaseChangedAtMs, ...workAtMs)
        : current.lastMessageAtMs;

    return applyStatusEvidence(
      { ...statusStateOf(current), lastActivityAtMs },
      { _tag: "Sweep", atMs, engaged },
    ).change;
  });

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
    requestKey: `${SWEEP_JOB}-${change.value.to}-${postId}-${atMs}`,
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

const openSweepCircles = Effect.fn("circleChat.sweep.openCircles")(function* (
  where: Prisma.ConversationCardWhereInput,
) {
  const db = yield* PrismaService;

  const circles = yield* db.conversationCard.findMany({
    where,
    distinct: ["teamId"],
    select: { teamId: true },
  });
  const open = yield* openCircles(Array.map(circles, ({ teamId }) => teamId));

  return HashMap.fromIterable(Array.map(open, (scope) => [scope.teamId, scope] as const));
});

const SWEPT_CARD_SELECT = {
  id: true,
  teamId: true,
} satisfies Prisma.ConversationCardSelect;

export const sweepQuietConversations = Effect.fn("circleChat.sweep.quiet")(function* (
  nowMs: number,
) {
  const db = yield* PrismaService;
  const settings = yield* structuringSettings;

  if (settings.visibility === "shadow") return 0;

  const since = new Date(nowMs - Duration.toMillis(QUIET_AFTER));
  const idle = {
    team: { kind: "chat" },
    lastMessageAt: { lt: since },
    phase: { in: [...OPEN_PHASES] },
    post: { mergedIntoPostId: null },
    statusChanges: { none: { cause: { in: [...AGREED_ITEM_CAUSES] }, evidenceAt: { gte: since } } },
  } satisfies Prisma.ConversationCardWhereInput;
  const circles = yield* openSweepCircles(idle);

  if (HashMap.isEmpty(circles)) return 0;

  const cards = yield* db.conversationCard.findMany({
    where: { ...idle, teamId: { in: Array.fromIterable(HashMap.keys(circles)) } },
    select: SWEPT_CARD_SELECT,
    orderBy: { lastMessageAt: "asc" },
    take: QUIET_SWEEP_LIMIT,
  });
  const quieted = yield* Effect.forEach(cards, ({ id, teamId }) =>
    Effect.transposeMapOption(HashMap.get(circles, teamId), (circle) =>
      sweepConversation({ circle, postId: id, atMs: nowMs, workAtMs: [], engaged: true }),
    ),
  );

  return Array.filter(Array.getSomes(quieted), (changed) => changed).length;
});

export const sweepUnengagedConversations = Effect.fn("circleChat.sweep.unengaged")(function* (
  nowMs: number,
) {
  const db = yield* PrismaService;
  const settings = yield* structuringSettings;

  if (settings.visibility === "shadow") return 0;

  const since = new Date(nowMs - Duration.toMillis(QUIET_UNENGAGED_AFTER));
  const idle = {
    team: { kind: "chat" },
    phase: "discussing",
    engaged: false,
    lastMessageAt: { lt: since, gte: new Date(nowMs - Duration.toMillis(QUIET_AFTER)) },
    post: { mergedIntoPostId: null },
    statusChanges: { none: { cause: { in: [...AGREED_ITEM_CAUSES] }, evidenceAt: { gte: since } } },
  } satisfies Prisma.ConversationCardWhereInput;
  const circles = yield* openSweepCircles(idle);

  if (HashMap.isEmpty(circles)) return 0;

  const cards = yield* db.conversationCard.findMany({
    where: { ...idle, teamId: { in: Array.fromIterable(HashMap.keys(circles)) } },
    select: SWEPT_CARD_SELECT,
    orderBy: { lastMessageAt: "asc" },
    take: QUIET_SWEEP_LIMIT,
  });
  const quieted = yield* Effect.forEach(cards, ({ id, teamId }) =>
    Effect.transposeMapOption(HashMap.get(circles, teamId), (circle) =>
      sweepConversation({ circle, postId: id, atMs: nowMs, workAtMs: [], engaged: false }),
    ),
  );

  return Array.filter(Array.getSomes(quieted), (changed) => changed).length;
});

export const expireIdleDoing = Effect.fn("circleChat.sweep.doing")(function* (nowMs: number) {
  const db = yield* PrismaService;
  const settings = yield* structuringSettings;

  if (settings.visibility === "shadow") return 0;

  const since = new Date(nowMs - Duration.toMillis(DOING_EXPIRES_AFTER));
  const stale = {
    team: { kind: "chat" },
    phase: "doing",
    lastMessageAt: { lt: since },
    phaseChangedAt: { lt: since },
    post: {
      mergedIntoPostId: null,
      memberAgentConversations: { none: { purpose: "execute", updatedAt: { gte: since } } },
      resources: {
        none: { ...LINKED_PULL_REQUEST, resource: { externalUpdatedAt: { gte: since } } },
      },
    },
  } satisfies Prisma.ConversationCardWhereInput;
  const circles = yield* openSweepCircles(stale);

  if (HashMap.isEmpty(circles)) return 0;

  const cards = yield* db.conversationCard.findMany({
    where: { ...stale, teamId: { in: Array.fromIterable(HashMap.keys(circles)) } },
    select: {
      ...SWEPT_CARD_SELECT,
      post: {
        select: {
          memberAgentConversations: {
            where: { purpose: "execute" },
            orderBy: { updatedAt: "desc" },
            take: 1,
            select: { updatedAt: true },
          },
          resources: {
            where: LINKED_PULL_REQUEST,
            select: { resource: { select: { externalUpdatedAt: true } } },
          },
        },
      },
    },
    orderBy: { lastMessageAt: "asc" },
    take: QUIET_SWEEP_LIMIT,
  });
  const expired = yield* Effect.forEach(cards, ({ id, teamId, post }) =>
    Effect.transposeMapOption(HashMap.get(circles, teamId), (circle) =>
      sweepConversation({
        circle,
        postId: id,
        atMs: nowMs,
        engaged: true,
        workAtMs: Array.map(
          [
            ...Array.map(post.memberAgentConversations, ({ updatedAt }) => updatedAt),
            ...Array.filterMap(post.resources, ({ resource }) =>
              Option.fromNullable(resource.externalUpdatedAt),
            ),
          ],
          (at) => at.getTime(),
        ),
      }),
    ),
  );

  return Array.filter(Array.getSomes(expired), (changed) => changed).length;
});
