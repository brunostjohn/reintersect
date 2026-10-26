import type {
  ActivityOpenRequest,
  ActivityReason,
  ActivityReasonEntry,
  ActivityRequestMode,
  ActivitySubjectKind,
  ActivitySubjectRef,
} from "./activity";
import { Array, Match, Option } from "effect";
import { ACTIVITY_ACT_CLEARS } from "./activity";

const LEGACY_NOTICE_REASONS: ReadonlyArray<ActivityReason> = ["movedFromDm"];

export const isLegacyRequestEntry = ({ tier, reason }: ActivityReasonEntry) =>
  tier === "needsYou" && !Array.contains(LEGACY_NOTICE_REASONS, reason);

interface LegacyIdentityOptions {
  readonly subjectKind: ActivitySubjectKind;
  readonly subjectId: string;
  readonly reason: ActivityReason;
  readonly target: string | null;
  readonly sourceKey: string;
  readonly at: number;
}

export const legacyOccurrenceKey = ({
  subjectKind,
  subjectId,
  reason,
  sourceKey,
  at,
}: Omit<LegacyIdentityOptions, "target">) =>
  sourceKey === "" ? `${subjectKind}:${subjectId}:${reason}:${at}` : sourceKey;

export const legacyRequestIdentity = ({
  subjectKind,
  subjectId,
  reason,
  target,
  sourceKey,
  at,
}: LegacyIdentityOptions) => {
  const occurrence = legacyOccurrenceKey({ subjectKind, subjectId, reason, sourceKey, at });

  return Match.value({ reason, subjectKind, target }).pipe(
    Match.when(
      { reason: (value) => value === "callLive" || value === "callSoon", subjectKind: "dm" },
      ({ target: callId }) => (callId === null ? `legacy:${occurrence}` : `call:${callId}:join`),
    ),
    Match.when(
      { reason: (value) => value === "callLive" || value === "callSoon", subjectKind: "call" },
      () => `call:${subjectId}:join`,
    ),
    Match.when(
      {
        reason: (value) => value === "promiseDue" || value === "promiseOverdue",
        subjectKind: "promise",
      },
      () => `promise:${subjectId}`,
    ),
    Match.when({ reason: "moveRequested", subjectKind: "moveRequest" }, () => `move:${subjectId}`),
    Match.when(
      { reason: "mentioned", target: Match.string },
      ({ target: commentId }) => `mention:${commentId}`,
    ),
    Match.when(
      { reason: "mentioned", subjectKind: "conversation" },
      () => `mention:post:${subjectId}`,
    ),
    Match.orElse(() => `legacy:${occurrence}`),
  );
};

export const legacyRequestMode = (reason: ActivityReason): ActivityRequestMode =>
  Array.contains(ACTIVITY_ACT_CLEARS.reply, reason) ? "conversational" : "exact";

export const legacyOpenRequest = (
  { kind, id }: ActivitySubjectRef,
  entry: ActivityReasonEntry,
): ActivityOpenRequest => ({
  identity: legacyRequestIdentity({
    subjectKind: kind,
    subjectId: id,
    reason: entry.reason,
    target: entry.target,
    sourceKey: entry.sourceKey,
    at: entry.at,
  }),
  mode: legacyRequestMode(entry.reason),
  reason: entry.reason,
  tier: entry.tier,
  verb: entry.verb,
  target: entry.target,
  actorId: entry.actorId,
  occurrenceKey: legacyOccurrenceKey({
    subjectKind: kind,
    subjectId: id,
    reason: entry.reason,
    sourceKey: entry.sourceKey,
    at: entry.at,
  }),
  key: null,
  occurredAt: entry.at,
});

export const asMirrorJoinRequest = (
  mirrorId: string,
  request: ActivityOpenRequest,
): ActivityOpenRequest =>
  request.identity === `call:${mirrorId}:join`
    ? { ...request, identity: `mirror:${mirrorId}:join` }
    : request;

interface LegacyRequestFamily {
  readonly matches: (identity: string) => boolean;
  readonly reasons: ReadonlyArray<ActivityReason>;
}

const AGENT_REQUEST_REASONS: ReadonlyArray<ActivityReason> = [
  "agentApproval",
  "agentQuestion",
  "agentNeedsInput",
];

const prefixed = (prefix: string) => (identity: string) => identity.startsWith(prefix);

const LEGACY_REQUEST_FAMILIES: ReadonlyArray<LegacyRequestFamily> = [
  { matches: prefixed("toolCall:"), reasons: AGENT_REQUEST_REASONS },
  { matches: prefixed("approval:"), reasons: AGENT_REQUEST_REASONS },
  { matches: prefixed("input:"), reasons: AGENT_REQUEST_REASONS },
  {
    matches: (identity) => identity.startsWith("run:") && identity.endsWith(":review"),
    reasons: ["agentChanges"],
  },
  { matches: prefixed("run:"), reasons: ["agentFailed"] },
  { matches: prefixed("integration:"), reasons: ["integrationLost"] },
  { matches: prefixed("status:"), reasons: ["agreed", "decisionReview", "waitingOnYou"] },
  {
    matches: (identity) => identity.startsWith("call:") && identity.endsWith(":recap"),
    reasons: ["callRecapToSend"],
  },
  {
    matches: (identity) => identity.startsWith("call:") && identity.endsWith(":join"),
    reasons: ["callSoon", "callLive"],
  },
  { matches: prefixed("followUp:"), reasons: ["followUp"] },
];

export const settlesLegacyRequest = (identity: string, request: ActivityOpenRequest) =>
  request.identity.startsWith("legacy:") &&
  Option.exists(
    Array.findFirst(LEGACY_REQUEST_FAMILIES, ({ matches }) => matches(identity)),
    ({ reasons }) => Array.contains(reasons, request.reason),
  );
