import type { OverlapFind } from "./job.ts";
import type { OverlapPassLog } from "./log.ts";
import type { OverlapSide, OverlapVerdict, PairTrail } from "./types.ts";
import { circleAgentReader } from "@reintersect/database/circleAgent";
import { CIRCLE_AGENT_FLAG } from "@reintersect/effect/schema";
import { Array, Clock, Effect, Either, Option, Order } from "effect";
import { storyContextLines } from "#ai/storiesContext";
import { Audience } from "#ai/tools/audience";
import { StoryContextSource } from "#ai/types";
import { CircleAgentUnpromptedScheduling, UnpromptedAnchor } from "#circleAgent/unpromptedTypes";
import { utcDay } from "#circleChat/periodicJobs";
import { settleDetectionLog } from "#circleChat/proactive/detectionLog";
import { circleAgentProactiveEnabled } from "#circleChat/proactive/spend";
import { voiceFree } from "#circleChat/voice/claim";
import { VoiceUnit } from "#circleChat/voice/types";
import { evaluateOrganizationFlag } from "#memory/flag";
import { buildOverlapBrief } from "./brief.ts";
import { findOverlapCandidates } from "./candidates.ts";
import { budgetVerdict, overlapBudget, workspaceGate } from "./gate.ts";
import { overlapRequestKey } from "./job.ts";
import { recordOverlapPass } from "./log.ts";
import { matchPair } from "./match.ts";
import { loadOverlapSource } from "./source.ts";
import { OverlapResult } from "./types.ts";

const NOTHING_JUDGED: PairTrail = { pairs: [], calls: [] };

const byAge = Order.combine(
  Order.mapInput(Order.number, ({ createdAtMs }: OverlapSide) => createdAtMs),
  Order.mapInput(Order.string, ({ postId }: OverlapSide) => postId),
);

export const homeAndOther = (a: OverlapSide, b: OverlapSide) =>
  Order.lessThanOrEqualTo(byAge)(a, b) ? ([a, b] as const) : ([b, a] as const);

export interface OverlapPairKeyOptions {
  readonly postIds: readonly [string, string];
  readonly nowMs: number;
}

export const overlapPairKey = ({ postIds, nowMs }: OverlapPairKeyOptions) =>
  `${Array.join(Array.sort(postIds, Order.string), "-")}-${utcDay(nowMs)}`;

export const overlapResultLabel = OverlapResult.$match({
  Ineligible: ({ reason }) => reason,
  Skipped: ({ verdict }) => `${verdict.verdict}:${verdict.reason}`,
  Scheduled: ({ outcome }) => outcome,
});

const verdictOf = (verdict: OverlapVerdict["verdict"], reason: string) => ({ verdict, reason });

const noMatchVerdict = ({ pairs }: PairTrail) =>
  Array.some(pairs, ({ confidence }) => confidence !== null)
    ? verdictOf("judge_rejected", "no_match")
    : verdictOf("below", "no_drivers");

export const findConversationOverlap = Effect.fn("circleChat.overlap.find")(function* ({
  teamId,
  postId,
}: OverlapFind) {
  const scheduling = yield* CircleAgentUnpromptedScheduling;

  const enabled = yield* circleAgentProactiveEnabled;

  if (!enabled) return OverlapResult.Ineligible({ reason: "disabled" });

  const nowMs = yield* Clock.currentTimeMillis;
  const loaded = yield* loadOverlapSource({ teamId, postId, nowMs });

  if (Either.isLeft(loaded)) return OverlapResult.Ineligible({ reason: loaded.left });

  const source = loaded.right;
  const agentOn = yield* evaluateOrganizationFlag({
    flag: CIRCLE_AGENT_FLAG,
    organizationId: source.scope.organizationId,
  });

  if (!agentOn) return OverlapResult.Ineligible({ reason: "agent_off" });

  const pass: OverlapPassLog = {
    source,
    teamId,
    requestKey: overlapRequestKey(postId, nowMs),
    nowMs,
    candidates: [],
    trail: NOTHING_JUDGED,
  };
  const skip = (verdict: OverlapVerdict, looked: OverlapPassLog = pass) =>
    Effect.map(recordOverlapPass({ ...looked, output: verdict }), (skippedId) =>
      OverlapResult.Skipped({ detectionId: skippedId, verdict }),
    );

  const gate = yield* workspaceGate({ source, nowMs });

  if (Option.isSome(gate)) return yield* skip(gate.value);

  const candidates = yield* findOverlapCandidates({ source, nowMs });

  if (!Array.isNonEmptyReadonlyArray(candidates)) {
    return yield* skip(verdictOf("below", "no_candidate"));
  }

  const match = yield* matchPair({ source, candidates, requestKey: pass.requestKey, nowMs });
  const judged = { ...pass, candidates, trail: match };

  if (match._tag === "JudgeFailed") {
    return yield* skip(verdictOf("jev_failed", "judge_failed"), judged);
  }
  if (match._tag === "Looking") return yield* skip(noMatchVerdict(match), judged);

  const [home, other] = homeAndOther(source, match.other);
  const driversOf = (side: OverlapSide) =>
    side.postId === source.postId ? match.drivers.source : match.drivers.other;
  const homed = { ...judged, teamId: home.scope.teamId };
  const budget = yield* overlapBudget({
    side: home,
    mentionedMemberIds: [...match.drivers.source, ...match.drivers.other],
    nowMs,
  });

  if (!budget.allowed) return yield* skip(budgetVerdict(budget.reason), homed);

  const voice = yield* voiceFree({
    units: [
      VoiceUnit.Conversation({ postId: home.postId }),
      VoiceUnit.Conversation({ postId: other.postId }),
    ],
    speaker: "overlap",
    now: new Date(nowMs),
  });

  if (voice._tag === "VoiceHeld") return yield* skip(verdictOf("voice", "voice"), homed);

  const sharedStories = yield* storyContextLines({
    reader: circleAgentReader({ orgId: home.scope.organizationId }),
    audience: Audience.Circle({
      circleId: home.scope.teamId,
      allowedCircleIds: [home.scope.teamId, other.scope.teamId],
      sourcePostId: home.postId,
      sourceReplyId: Option.none(),
    }),
    source: StoryContextSource.SharedConversations({
      conversationIds: [home.postId, other.postId],
    }),
  });
  const detection = yield* buildOverlapBrief({
    home: { side: home, driverIds: driversOf(home) },
    other: { side: other, driverIds: driversOf(other) },
    answer: match.answer,
    threshold: match.threshold,
    story: Array.head(sharedStories),
  });
  const detectionId = yield* recordOverlapPass({ ...homed, output: detection });
  const outcome = yield* scheduling.schedule({
    organizationId: home.scope.organizationId,
    circleId: home.scope.teamId,
    sourceKey: overlapPairKey({ postIds: [home.postId, other.postId], nowMs }),
    anchor: UnpromptedAnchor.Overlap({
      homeTeamId: home.scope.teamId,
      homePostId: home.postId,
      otherTeamId: other.scope.teamId,
      otherPostId: other.postId,
    }),
    origin: { _tag: "Overlap", detectionId, homePostId: home.postId, otherPostId: other.postId },
    connectionMemberId: Option.none(),
  });

  yield* settleDetectionLog({ id: detectionId, outcome });
  yield* Effect.annotateCurrentSpan({
    "circle_chat.overlap.home_post_id": home.postId,
    "circle_chat.overlap.other_post_id": other.postId,
    "circle_chat.overlap.schedule": outcome,
  });

  return OverlapResult.Scheduled({ detectionId, outcome });
});
