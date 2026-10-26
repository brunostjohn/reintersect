import type {
  ActivityAct,
  ActivityOpenRequest,
  ActivityReason,
  ActivityReasonEntry,
  ActivityRequestMode,
  ActivitySubjectKind,
  ActivitySubjectRef,
} from "./activity";
import type { ActivityRequestRecord, ActivityRow } from "./activityRow";
import { Array, Match, Option, pipe } from "effect";
import { ACTIVITY_ACT_CLEARS } from "./activity";
import { withOpenRequests } from "./activityRow";

export interface SettleLegacyActivityActOptions {
  readonly row: ActivityRow;
  readonly act: ActivityAct;
  readonly now: number;
}

export const withoutActivityRequestReasons = (
  row: ActivityRow,
  reasons: ReadonlyArray<ActivityReason>,
) =>
  withOpenRequests(
    row,
    Array.filter(row.openRequests, ({ reason }) => !Array.contains(reasons, reason)),
  );

export const readActivityRow = (row: ActivityRow, now: number): ActivityRow => ({
  ...row,
  readThroughKey: row.lastStreamKey ?? row.readThroughKey,
  readAt: now,
  unread: row.manualUnread && row.unread,
});

export const settleLegacyActivityAct = ({ row, act, now }: SettleLegacyActivityActOptions) =>
  readActivityRow(withoutActivityRequestReasons(row, ACTIVITY_ACT_CLEARS[act]), now);

export const withoutActivitySources = (row: ActivityRow, sourceKeys: ReadonlyArray<string>) => ({
  ...withOpenRequests(
    row,
    Array.filter(
      row.openRequests,
      ({ occurrenceKey }) => !Array.contains(sourceKeys, occurrenceKey),
    ),
  ),
  reasons: Array.filter(row.reasons, ({ sourceKey }) => !Array.contains(sourceKeys, sourceKey)),
});

const LEGACY_NOTICE_REASONS: ReadonlyArray<ActivityReason> = ["movedFromDm"];

export const isLegacyRequestEntry = ({ tier, reason }: ActivityReasonEntry) =>
  tier === "needsYou" && !Array.contains(LEGACY_NOTICE_REASONS, reason);

const requestOfEntry = (subject: ActivitySubjectRef, entry: ActivityReasonEntry) => {
  if (entry.request !== undefined) {
    return Option.some<ActivityOpenRequest>({
      ...legacyOpenRequest(subject, entry),
      identity: entry.request.identity,
      mode: entry.request.mode,
    });
  }

  return isLegacyRequestEntry(entry)
    ? Option.some(legacyOpenRequest(subject, entry))
    : Option.none();
};

export interface SettleActivitySourcesOptions {
  readonly row: ActivityRow;
  readonly sourceKeys: ReadonlyArray<string>;
  readonly now: number;
}

export const settleActivitySources = ({ row, sourceKeys, now }: SettleActivitySourcesOptions) => {
  const settled = withoutActivitySources(row, sourceKeys);
  const empty =
    Array.isEmptyReadonlyArray(settled.reasons) && Array.isEmptyReadonlyArray(settled.openRequests);

  return empty ? readActivityRow(settled, now) : settled;
};

export interface UndoLegacyActivityDoneOptions {
  readonly row: ActivityRow;
  readonly records: ReadonlyArray<ActivityRequestRecord>;
}

export const undoLegacyActivityDone = ({ row, records }: UndoLegacyActivityDoneOptions) => {
  const dismissed = Array.filterMap(records, (record) =>
    record.memberId === row.memberId && record.kind === "dismissed" && record.at === row.deletedAt
      ? Option.some(record.requestIdentity)
      : Option.none(),
  );
  const restored = pipe(
    Array.filterMap(row.reasons, (entry): Option.Option<ActivityOpenRequest> => {
      const request = requestOfEntry(row.subject, entry);

      return Option.filter(request, ({ identity }) => Array.contains(dismissed, identity));
    }),
    Array.dedupeWith(
      (left: ActivityOpenRequest, right: ActivityOpenRequest) => left.identity === right.identity,
    ),
  );

  return {
    row: {
      ...withOpenRequests(row, Array.appendAll(row.openRequests, restored)),
      deletedAt: null,
      deletedThroughKey: null,
    },
    removedRecordIdentities: Array.map(restored, ({ identity }) => identity),
  };
};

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
