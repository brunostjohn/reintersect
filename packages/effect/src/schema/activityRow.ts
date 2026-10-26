import type {
  ActivityDeleteUndo,
  ActivityOpenRequest,
  ActivityReasonEntry,
  ActivityRequestRecordKind,
  ActivitySubjectRef,
} from "./activity";
import type { ActivityMemberSignal } from "./activitySignal";
import { Array, Option, Order, Predicate, pipe } from "effect";
import { ACTIVITY_ITEM_MAX_REASONS } from "./activity";
import { strongestActivityEntry } from "./activityItem";

export interface ActivityRow {
  readonly id: string;
  readonly memberId: string;
  readonly subject: ActivitySubjectRef;
  readonly reasons: ReadonlyArray<ActivityReasonEntry>;
  readonly openRequests: ReadonlyArray<ActivityOpenRequest>;
  readonly hasOpenRequest: boolean;
  readonly lastStreamKey: string | null;
  readonly lastEventAt: number;
  readonly readThroughKey: string | null;
  readonly readAt: number | null;
  readonly unread: boolean;
  readonly manualUnread: boolean;
  readonly lastRepliedKey: string | null;
  readonly snoozedUntil: number | null;
  readonly snoozeUntilReply: boolean;
  readonly deletedAt: number | null;
  readonly deletedThroughKey: string | null;
  readonly deleteUndo: ActivityDeleteUndo | null;
  readonly unavailableAt: number | null;
  readonly summaryRevision: number;
  readonly summaryGenerationCount: number;
  readonly lastSummaryAt: number | null;
}

export interface ActivityRequestRecord {
  readonly memberId: string;
  readonly requestIdentity: string;
  readonly kind: ActivityRequestRecordKind;
  readonly at: number;
}

export type ActivityAdmissionOutcome =
  | "applied"
  | "alreadyRead"
  | "replayed"
  | "belowDeleteBoundary"
  | "unavailable";

export type ActivityRequestAdmission = "none" | "open" | "settledOnArrival";

export interface ActivityAdmission {
  readonly row: Option.Option<ActivityRow>;
  readonly outcome: ActivityAdmissionOutcome;
  readonly request: ActivityRequestAdmission;
  readonly wokeSnooze: boolean;
}

export interface AdmitActivitySignalOptions {
  readonly signal: ActivityMemberSignal;
  readonly row: Option.Option<ActivityRow>;
  readonly records: ReadonlyArray<ActivityRequestRecord>;
  readonly rowId: string;
}

export const latestActivityKey = (...keys: ReadonlyArray<string | null>) =>
  pipe(
    Array.filter(keys, Predicate.isNotNull),
    Array.match({ onEmpty: () => null, onNonEmpty: Array.max(Order.string) }),
  );

export const latestActivityTime = (...times: ReadonlyArray<number | null>) =>
  pipe(
    Array.filter(times, Predicate.isNotNull),
    Array.match({ onEmpty: () => null, onNonEmpty: Array.max(Order.number) }),
  );

export const withOpenRequests = (
  row: ActivityRow,
  openRequests: ReadonlyArray<ActivityOpenRequest>,
): ActivityRow => ({ ...row, openRequests, hasOpenRequest: openRequests.length > 0 });

export const isActivityRowSnoozed = (row: ActivityRow, now: number) =>
  row.snoozeUntilReply || (row.snoozedUntil !== null && row.snoozedUntil > now);

export const isActivityRowVisible = (row: ActivityRow, now: number) =>
  row.deletedAt === null && !isActivityRowSnoozed(row, now);

export const legacyActivityState = (row: ActivityRow, now: number) => {
  if (row.deletedAt !== null) return "done" as const;

  if (isActivityRowSnoozed(row, now)) return "snoozed" as const;

  return row.unread ? ("new" as const) : ("seen" as const);
};

export const legacyActivityTier = (row: ActivityRow) =>
  row.hasOpenRequest ? ("needsYou" as const) : ("worthKnowing" as const);

const emptyRow = (signal: ActivityMemberSignal, id: string): ActivityRow => ({
  id,
  memberId: signal.memberId,
  subject: signal.subject,
  reasons: [],
  openRequests: [],
  hasOpenRequest: false,
  lastStreamKey: null,
  lastEventAt: signal.occurredAt,
  readThroughKey: null,
  readAt: null,
  unread: false,
  manualUnread: false,
  lastRepliedKey: null,
  snoozedUntil: null,
  snoozeUntilReply: false,
  deletedAt: null,
  deletedThroughKey: null,
  deleteUndo: null,
  unavailableAt: null,
  summaryRevision: 0,
  summaryGenerationCount: 0,
  lastSummaryAt: null,
});

const isBelowDeleteBoundary = (row: ActivityRow, signal: ActivityMemberSignal) => {
  const key = signal.position?.key ?? null;

  if (key !== null && row.deletedThroughKey !== null) return key <= row.deletedThroughKey;

  return row.deletedAt !== null && signal.occurredAt <= row.deletedAt;
};

const isAlreadyRead = (row: ActivityRow, signal: ActivityMemberSignal) => {
  if (signal.position === null) {
    const readAt = latestActivityTime(row.readAt, signal.readAt);

    return readAt !== null && signal.occurredAt <= readAt;
  }

  const readThrough = latestActivityKey(row.readThroughKey, signal.readThroughKey);

  return readThrough !== null && signal.position.key <= readThrough;
};

const isRepliedPast = (row: ActivityRow, signal: ActivityMemberSignal) => {
  if (signal.position === null) {
    return signal.repliedAt !== null && signal.occurredAt <= signal.repliedAt;
  }

  const repliedThrough = latestActivityKey(row.lastRepliedKey, signal.repliedThroughKey);

  return repliedThrough !== null && signal.position.key <= repliedThrough;
};

type RequestAdmissionOptions = Omit<AdmitActivitySignalOptions, "row" | "rowId"> & {
  readonly row: ActivityRow;
};

const requestAdmissionOf = ({
  row,
  signal,
  records,
}: RequestAdmissionOptions): ActivityRequestAdmission => {
  const { request } = signal;

  if (request === null) return "none";

  const recorded = Array.some(
    records,
    ({ memberId, requestIdentity }) =>
      memberId === signal.memberId && requestIdentity === request.identity,
  );
  const replied = request.mode === "conversational" && isRepliedPast(row, signal);

  return recorded || replied ? "settledOnArrival" : "open";
};

interface ReplayOptions {
  readonly existing: Option.Option<ActivityRow>;
  readonly signal: ActivityMemberSignal;
  readonly records: ReadonlyArray<ActivityRequestRecord>;
}

const isReplayedSignal = ({ existing, signal, records }: ReplayOptions) =>
  Option.exists(
    existing,
    ({ reasons }) =>
      Array.some(reasons, ({ sourceKey }) => sourceKey === signal.occurrenceKey) ||
      (signal.request?.mode === "exact" &&
        Array.some(
          records,
          ({ memberId, requestIdentity, kind }) =>
            kind === "settled" &&
            memberId === signal.memberId &&
            requestIdentity === signal.request?.identity,
        )),
  );

const entryOf = (signal: ActivityMemberSignal): ActivityReasonEntry => ({
  reason: signal.reason,
  tier: signal.tier,
  actorId: signal.actorId,
  at: signal.occurredAt,
  sourceKey: signal.occurrenceKey,
  target: signal.target,
  verb: signal.verb,
  ...(signal.request === null ? {} : { request: signal.request }),
});

const openRequestOf = (
  signal: ActivityMemberSignal,
  { identity, mode }: NonNullable<ActivityMemberSignal["request"]>,
): ActivityOpenRequest => ({
  identity,
  mode,
  reason: signal.reason,
  tier: signal.tier,
  verb: signal.verb,
  target: signal.target,
  actorId: signal.actorId,
  occurrenceKey: signal.occurrenceKey,
  key: signal.position?.key ?? null,
  occurredAt: signal.occurredAt,
});

const withNewestRequest = (
  openRequests: ReadonlyArray<ActivityOpenRequest>,
  incoming: ActivityOpenRequest,
) =>
  Option.match(
    Array.findFirstIndex(openRequests, ({ identity }) => identity === incoming.identity),
    {
      onNone: () => Array.append(openRequests, incoming),
      onSome: (index) =>
        Array.modify(openRequests, index, (current) =>
          incoming.occurredAt >= current.occurredAt ? incoming : current,
        ),
    },
  );

const isSettledEntry =
  (openRequests: ReadonlyArray<ActivityOpenRequest>) => (entry: ActivityReasonEntry) =>
    entry.request !== undefined &&
    !Array.some(openRequests, ({ identity }) => identity === entry.request?.identity);

const strongestLiveEntry = (
  reasons: ReadonlyArray<ActivityReasonEntry>,
  openRequests: ReadonlyArray<ActivityOpenRequest>,
) => strongestActivityEntry(Array.filter(reasons, (entry) => !isSettledEntry(openRequests)(entry)));

export const capActivityReasons = (
  reasons: ReadonlyArray<ActivityReasonEntry>,
  openRequests: ReadonlyArray<ActivityOpenRequest>,
) =>
  reasons.length <= ACTIVITY_ITEM_MAX_REASONS
    ? reasons
    : pipe(
        Array.sort(
          reasons,
          Order.mapInput(Order.number, ({ at }: ActivityReasonEntry) => at),
        ),
        Array.takeRight(ACTIVITY_ITEM_MAX_REASONS - 1),
        (recent) =>
          Option.match(strongestLiveEntry(reasons, openRequests), {
            onNone: () => recent,
            onSome: (strongest) =>
              Array.prepend(
                Array.filter(recent, ({ sourceKey }) => sourceKey !== strongest.sourceKey),
                strongest,
              ),
          }),
      );

export const leadingActivityReason = (row: Pick<ActivityRow, "reasons" | "openRequests">) =>
  strongestLiveEntry(row.reasons, row.openRequests);

const requestsWith = (
  openRequests: ReadonlyArray<ActivityOpenRequest>,
  signal: ActivityMemberSignal,
) =>
  Option.match(Option.fromNullable(signal.request), {
    onNone: () => openRequests,
    onSome: (open) => withNewestRequest(openRequests, openRequestOf(signal, open)),
  });

interface MergedReadSnapshotOptions {
  readonly row: ActivityRow;
  readonly signal: ActivityMemberSignal;
  readonly lastStreamKey: string | null;
  readonly lastEventAt: number;
}

interface SnapshotCoverageOptions extends MergedReadSnapshotOptions {
  readonly readThroughKey: string | null;
  readonly readAt: number | null;
}

const snapshotCoversRow = ({
  row,
  signal,
  lastStreamKey,
  lastEventAt,
  readThroughKey,
  readAt,
}: SnapshotCoverageOptions) => {
  const readSince = (at: number) => readAt !== null && at <= readAt;

  if (lastStreamKey === null) return readSince(lastEventAt);

  const streamCovered = readThroughKey !== null && lastStreamKey <= readThroughKey;

  if (signal.position === null) return streamCovered && readSince(signal.occurredAt);

  return streamCovered && (!row.unread || readAt === null || readSince(row.lastEventAt));
};

const mergedReadSnapshot = (options: MergedReadSnapshotOptions) => {
  const readThroughKey = latestActivityKey(
    options.row.readThroughKey,
    options.signal.readThroughKey,
  );
  const readAt = latestActivityTime(options.row.readAt, options.signal.readAt);
  const covered = snapshotCoversRow({ ...options, readThroughKey, readAt });

  return { readThroughKey, readAt, coversRow: covered && !options.row.manualUnread };
};

export const admitActivitySignal = ({
  signal,
  row: existing,
  records,
  rowId,
}: AdmitActivitySignalOptions): ActivityAdmission => {
  const row = Option.getOrElse(existing, () => emptyRow(signal, rowId));
  const unchanged = (outcome: ActivityAdmissionOutcome): ActivityAdmission => ({
    row: existing,
    outcome,
    request: "none",
    wokeSnooze: false,
  });

  if (row.unavailableAt !== null && signal.occurredAt <= row.unavailableAt) {
    return unchanged("unavailable");
  }

  if (isBelowDeleteBoundary(row, signal)) return unchanged("belowDeleteBoundary");

  if (isReplayedSignal({ existing, signal, records })) return unchanged("replayed");

  const read = isAlreadyRead(row, signal);
  const quiet = read || signal.watching;
  const request = requestAdmissionOf({ row, signal, records });
  const newRequest = pipe(
    Option.fromNullable(signal.request),
    Option.filter(
      ({ identity }) =>
        request === "open" &&
        !Array.some(row.openRequests, (current) => current.identity === identity),
    ),
  );
  const freshReason = !quiet;
  const wokeReplySnooze = row.snoozeUntilReply && (signal.actorId !== null || request === "open");
  const wokeSnooze = (Option.isSome(newRequest) && row.snoozedUntil !== null) || wokeReplySnooze;
  const openRequests =
    request === "open" ? requestsWith(row.openRequests, signal) : row.openRequests;
  const lastStreamKey = latestActivityKey(row.lastStreamKey, signal.position?.key ?? null);
  const lastEventAt = Math.max(row.lastEventAt, signal.occurredAt);
  const { readThroughKey, readAt, coversRow } = mergedReadSnapshot({
    row,
    signal,
    lastStreamKey,
    lastEventAt,
  });
  const next = withOpenRequests(
    {
      ...row,
      reasons: freshReason
        ? capActivityReasons(Array.append(row.reasons, entryOf(signal)), openRequests)
        : row.reasons,
      lastStreamKey,
      lastEventAt,
      readThroughKey,
      readAt,
      unread: !coversRow && (row.unread || !quiet),
      deletedAt: null,
      unavailableAt: null,
      snoozedUntil: wokeSnooze ? null : row.snoozedUntil,
      snoozeUntilReply: row.snoozeUntilReply && !wokeReplySnooze,
      summaryRevision: freshReason ? row.summaryRevision + 1 : row.summaryRevision,
    },
    openRequests,
  );

  return {
    row: Option.some(next),
    outcome: read ? "alreadyRead" : "applied",
    request,
    wokeSnooze,
  };
};
