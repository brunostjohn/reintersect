import type {
  ActivityReason,
  ActivityTier,
  ActivityVerb,
  CallJoinSignalSchema,
  CallNoticeSignalSchema,
} from "@reintersect/effect/schema";
import type { ActivitySignalBuilderInput } from "#activity/notificationSignals";
import { PrismaService } from "@reintersect/database";
import { Array, Effect } from "effect";
import { loadActivityFacts } from "#lib/notifications/activityFacts";
import { contextOfFacts } from "./conversation";

type CallJoinSignal = typeof CallJoinSignalSchema.Type;

type CallNoticeSignal = typeof CallNoticeSignalSchema.Type;

type MirrorKind = "connect-call-started" | "connect-call-summary-ready";

interface MirrorPlacement {
  readonly reason: ActivityReason;
  readonly tier: ActivityTier;
  readonly verb: ActivityVerb;
}

const MIRROR_PLACEMENTS: Readonly<Record<MirrorKind, MirrorPlacement>> = {
  "connect-call-started": { reason: "callLive", tier: "needsYou", verb: "join" },
  "connect-call-summary-ready": { reason: "callSummary", tier: "worthKnowing", verb: "readRecap" },
};

const mirrorSignals = Effect.fn("activity.signals.callMirror")(function* (
  kind: MirrorKind,
  { payload: { mirrorId }, memberIds }: ActivitySignalBuilderInput<{ readonly mirrorId: string }>,
) {
  const db = yield* PrismaService;

  const mirror = yield* db.connectCallMirror.findUnique({
    where: { id: mirrorId },
    select: {
      teamId: true,
      postId: true,
      startedAt: true,
      summaryAt: true,
      createdAt: true,
      team: { select: { orgId: true } },
    },
  });

  if (mirror === null) return [];

  const facts = yield* loadActivityFacts("conversation", { postId: mirror.postId });
  const placement = MIRROR_PLACEMENTS[kind];
  const at =
    kind === "connect-call-started"
      ? (mirror.startedAt ?? mirror.createdAt).getTime()
      : (mirror.summaryAt ?? mirror.createdAt).getTime();
  const subject = { kind: "call" as const, id: mirrorId };
  const occurrenceKey =
    kind === "connect-call-started"
      ? `mirror:${mirrorId}:live:${at}`
      : `mirror:${mirrorId}:summary:${at}`;

  if (kind === "connect-call-summary-ready") {
    return [
      {
        kind,
        organizationId: mirror.team.orgId,
        context: contextOfFacts(facts),
        subject,
        occurrenceKey,
        actorId: null,
        occurredAt: at,
        watchingMemberIds: [],
        audience: Array.map(memberIds, (memberId) => ({
          memberId,
          ...placement,
          target: mirrorId,
          readAt: null,
        })),
      } satisfies CallNoticeSignal,
    ];
  }

  return [
    {
      kind,
      organizationId: mirror.team.orgId,
      context: contextOfFacts(facts),
      subject,
      occurrenceKey,
      actorId: null,
      occurredAt: at,
      watchingMemberIds: [],
      audience: Array.map(memberIds, (memberId) => ({
        memberId,
        ...placement,
        target: mirrorId,
        readAt: null,
        repliedAt: null,
        request: { identity: `mirror:${mirrorId}:join`, mode: "exact" as const },
      })),
    } satisfies CallJoinSignal,
  ];
});

export const connectCallStartedSignals = (
  input: ActivitySignalBuilderInput<{ readonly mirrorId: string }>,
) => mirrorSignals("connect-call-started", input);

export const connectCallSummaryReadySignals = (
  input: ActivitySignalBuilderInput<{ readonly mirrorId: string }>,
) => mirrorSignals("connect-call-summary-ready", input);
