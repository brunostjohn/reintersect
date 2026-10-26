import type { ActivityDeleteUndo, ActivityOpenRequest, ActivityReasonEntry } from "./activity";
import type { ActivityDomainAct } from "./activityDomainAct";
import type { ActivityRequestRecord, ActivityRow } from "./activityRow";
import { Array, Match, Option, Order } from "effect";
import {
  isActivityRowVisible,
  latestActivityKey,
  latestActivityTime,
  withOpenRequests,
} from "./activityRow";

export type ActivityUndo =
  | {
      readonly _tag: "read";
      readonly rowId: string;
      readonly unread: boolean;
      readonly manualUnread: boolean;
      readonly readAt: number | null;
      readonly reasons: ReadonlyArray<ActivityReasonEntry>;
      readonly summaryGenerationCount: number;
      readonly lastSummaryAt: number | null;
    }
  | ({ readonly _tag: "delete"; readonly rowId: string } & ActivityDeleteUndo);

export type ActivityControl =
  | { readonly _tag: "open" }
  | { readonly _tag: "markUnread" }
  | { readonly _tag: "snooze"; readonly until: number }
  | { readonly _tag: "wake" }
  | { readonly _tag: "delete" }
  | { readonly _tag: "undo"; readonly undo: ActivityUndo };

export interface ActivityTransition {
  readonly row: Option.Option<ActivityRow>;
  readonly records: ReadonlyArray<ActivityRequestRecord>;
  readonly removedRecordIdentities: ReadonlyArray<string>;
  readonly undo: Option.Option<ActivityUndo>;
}

export interface ApplyActivityActOptions {
  readonly act: ActivityDomainAct;
  readonly row: Option.Option<ActivityRow>;
}

export interface ApplyActivityControlOptions {
  readonly control: ActivityControl;
  readonly row: ActivityRow;
  readonly records: ReadonlyArray<ActivityRequestRecord>;
  readonly now: number;
}

export interface BulkActivityOptions {
  readonly rows: ReadonlyArray<ActivityRow>;
  readonly records: ReadonlyArray<ActivityRequestRecord>;
  readonly now: number;
}

const UNCHANGED = { records: [], removedRecordIdentities: [], undo: Option.none() } as const;

const withoutRequests = (row: ActivityRow, settles: (request: ActivityOpenRequest) => boolean) =>
  withOpenRequests(
    row,
    Array.filter(row.openRequests, (request) => !settles(request)),
  );

const isReadThrough = (
  row: ActivityRow,
  { position, at }: Extract<ActivityDomainAct, { _tag: "readThrough" }>,
) => {
  if (row.lastStreamKey === null || position === null) return row.lastEventAt <= at;

  return row.lastStreamKey <= position.key;
};

const settleExactly = (
  row: Option.Option<ActivityRow>,
  act: Extract<ActivityDomainAct, { _tag: "requestResolved" | "requestCancelled" }>,
): ActivityTransition => ({
  ...UNCHANGED,
  row: Option.map(row, (current) =>
    withoutRequests(current, ({ identity }) => identity === act.requestIdentity),
  ),
  records: [
    { memberId: act.memberId, requestIdentity: act.requestIdentity, kind: "settled", at: act.at },
  ],
});

const loseSubject = (
  row: Option.Option<ActivityRow>,
  { at }: Extract<ActivityDomainAct, { _tag: "subjectRemoved" | "accessLost" }>,
): ActivityTransition => ({
  ...UNCHANGED,
  row: Option.map(row, (current) => ({
    ...withOpenRequests(current, []),
    unavailableAt: latestActivityTime(current.unavailableAt, at),
  })),
});

export const applyActivityDomainAct = ({ act, row }: ApplyActivityActOptions): ActivityTransition =>
  Match.valueTags(act, {
    replied: ({ position, at }) => ({
      ...UNCHANGED,
      row: Option.map(row, (current) => ({
        ...withoutRequests(
          current,
          ({ mode, key, occurredAt }) =>
            mode === "conversational" &&
            (key !== null && position !== null ? key <= position.key : occurredAt <= at),
        ),
        lastRepliedKey: latestActivityKey(current.lastRepliedKey, position?.key ?? null),
      })),
    }),
    readThrough: (readThrough) => ({
      ...UNCHANGED,
      row: Option.map(row, (current) => ({
        ...current,
        readThroughKey: latestActivityKey(
          current.readThroughKey,
          readThrough.position?.key ?? null,
        ),
        readAt: latestActivityTime(current.readAt, readThrough.at),
        unread: current.unread && (current.manualUnread || !isReadThrough(current, readThrough)),
      })),
    }),
    requestResolved: (resolved) => settleExactly(row, resolved),
    requestCancelled: (cancelled) => settleExactly(row, cancelled),
    subjectRemoved: (removed) => loseSubject(row, removed),
    accessLost: (lost) => loseSubject(row, lost),
  });

const reasonsAfterOpen = ({ reasons, openRequests }: ActivityRow) => {
  const latest = Array.last(
    Array.sort(
      reasons,
      Order.mapInput(Order.number, ({ at }: ActivityReasonEntry) => at),
    ),
  );

  return Array.filter(
    reasons,
    (entry) =>
      Option.exists(latest, ({ sourceKey }) => sourceKey === entry.sourceKey) ||
      (entry.request !== undefined &&
        Array.some(openRequests, ({ identity }) => identity === entry.request?.identity)),
  );
};

const open = (row: ActivityRow, now: number): ActivityTransition => ({
  ...UNCHANGED,
  row: Option.some({
    ...row,
    readThroughKey: latestActivityKey(row.readThroughKey, row.lastStreamKey),
    readAt: now,
    unread: false,
    manualUnread: false,
    reasons: reasonsAfterOpen(row),
    summaryGenerationCount: 0,
    lastSummaryAt: null,
  }),
  undo: Option.some({
    _tag: "read",
    rowId: row.id,
    unread: row.unread,
    manualUnread: row.manualUnread,
    readAt: row.readAt,
    reasons: row.reasons,
    summaryGenerationCount: row.summaryGenerationCount,
    lastSummaryAt: row.lastSummaryAt,
  }),
});

const recordOf =
  (row: ActivityRow, records: ReadonlyArray<ActivityRequestRecord>) => (identity: string) =>
    Array.findFirst(
      records,
      (record) => record.memberId === row.memberId && record.requestIdentity === identity,
    );

const remove = (
  row: ActivityRow,
  records: ReadonlyArray<ActivityRequestRecord>,
  now: number,
): ActivityTransition => {
  if (row.deletedAt !== null) return { ...UNCHANGED, row: Option.none() };

  const held = recordOf(row, records);
  const deleteUndo: ActivityDeleteUndo = {
    deletedAt: row.deletedAt,
    deletedThroughKey: row.deletedThroughKey,
    openRequests: Array.filter(row.openRequests, ({ identity }) => Option.isNone(held(identity))),
  };

  return {
    ...UNCHANGED,
    row: Option.some({
      ...withOpenRequests(row, []),
      readAt: latestActivityTime(row.readAt, now),
      deletedAt: now,
      deletedThroughKey: latestActivityKey(row.deletedThroughKey, row.lastStreamKey),
      deleteUndo,
    }),
    records: Array.map(deleteUndo.openRequests, ({ identity }) => ({
      memberId: row.memberId,
      requestIdentity: identity,
      kind: "dismissed" as const,
      at: now,
    })),
    undo: Option.some({ _tag: "delete", rowId: row.id, ...deleteUndo }),
  };
};

const undo = (
  row: ActivityRow,
  records: ReadonlyArray<ActivityRequestRecord>,
  previous: ActivityUndo,
): ActivityTransition =>
  Match.valueTags(previous, {
    read: (restored) => ({
      ...UNCHANGED,
      row: Option.some({
        ...row,
        unread: restored.unread || row.unread,
        manualUnread: restored.manualUnread || row.manualUnread,
        readAt: latestActivityTime(row.readAt, restored.readAt),
        reasons: Array.unionWith(
          restored.reasons,
          row.reasons,
          (left, right) => left.sourceKey === right.sourceKey,
        ),
        summaryGenerationCount: restored.summaryGenerationCount,
        lastSummaryAt: restored.lastSummaryAt,
      }),
    }),
    delete: ({ deletedAt, deletedThroughKey, openRequests }) => {
      const held = recordOf(row, records);
      const restored = Array.filter(openRequests, ({ identity }) =>
        Option.exists(held(identity), ({ kind }) => kind === "dismissed"),
      );

      return {
        ...UNCHANGED,
        row: Option.some({
          ...withOpenRequests(
            row,
            Array.appendAll(
              row.openRequests,
              Array.filter(
                restored,
                ({ identity }) =>
                  !Array.some(row.openRequests, (current) => current.identity === identity),
              ),
            ),
          ),
          deletedAt,
          deletedThroughKey,
          deleteUndo: null,
        }),
        removedRecordIdentities: Array.map(restored, ({ identity }) => identity),
      };
    },
  });

export const applyActivityControl = ({
  control,
  row,
  records,
  now,
}: ApplyActivityControlOptions): ActivityTransition =>
  Match.valueTags(control, {
    open: () => open(row, now),
    markUnread: () => ({
      ...UNCHANGED,
      row: Option.some({ ...row, unread: true, manualUnread: true }),
    }),
    snooze: ({ until }) => ({ ...UNCHANGED, row: Option.some({ ...row, snoozedUntil: until }) }),
    wake: () => ({
      ...UNCHANGED,
      row: Option.some({ ...row, snoozedUntil: null, snoozeUntilReply: false }),
    }),
    delete: () => remove(row, records, now),
    undo: ({ undo: previous }) => undo(row, records, previous),
  });

export const isActivityRowSnoozeDue = (row: ActivityRow, now: number) =>
  row.snoozedUntil !== null && row.snoozedUntil <= now;

const collect = (transitions: ReadonlyArray<ActivityTransition>) => ({
  rows: Array.flatMap(transitions, ({ row }) => Option.toArray(row)),
  records: Array.flatMap(transitions, ({ records }) => records),
  undo: Array.flatMap(transitions, ({ undo: entry }) => Option.toArray(entry)),
});

export const markAllActivityRead = ({ rows, now }: Omit<BulkActivityOptions, "records">) => {
  const affected = Array.filter(rows, (row) => row.unread && isActivityRowVisible(row, now));

  return { ...collect(Array.map(affected, (row) => open(row, now))), affected: affected.length };
};

export const deleteActivityRows = ({ rows, records, now }: BulkActivityOptions) =>
  Array.reduce(rows, Array.empty<ActivityTransition>(), (transitions, row) =>
    Array.append(
      transitions,
      remove(
        row,
        Array.appendAll(
          records,
          Array.flatMap(transitions, (transition) => transition.records),
        ),
        now,
      ),
    ),
  );

export const deleteAllActivityRead = ({ rows, records, now }: BulkActivityOptions) => {
  const [deletable, kept] = Array.partition(
    Array.filter(rows, (row) => !row.unread && isActivityRowVisible(row, now)),
    ({ hasOpenRequest }) => hasOpenRequest,
  );

  return {
    ...collect(deleteActivityRows({ rows: deletable, records, now })),
    affected: deletable.length,
    skipped: kept.length,
  };
};
