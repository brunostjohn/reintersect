import type {
  ActivityAct,
  ActivityItemState,
  ActivityReason,
  ActivityReasonEntry,
  ActivityTier,
  ActivityVerb,
} from "./activity";
import { Array, Option, Order, pipe } from "effect";
import {
  ACTIVITY_ACT_CLEARS,
  ACTIVITY_ITEM_MAX_REASONS,
  ACTIVITY_URGENCY,
  ACTIVITY_WAKE_ON_REPEAT,
} from "./activity";

export interface ActivityPlacement {
  readonly tier: ActivityTier;
  readonly reason: ActivityReason;
  readonly reasonActorId: string | null;
  readonly reasonAt: number;
  readonly primaryVerb: ActivityVerb | null;
  readonly target: string | null;
  readonly urgency: number;
}

export interface ActivityItemFields extends ActivityPlacement {
  readonly reasons: ReadonlyArray<ActivityReasonEntry>;
  readonly sourceKeys: ReadonlyArray<string>;
  readonly state: ActivityItemState;
  readonly snoozedUntil: number | null;
  readonly snoozeUntilReply: boolean;
  readonly snoozedReason: ActivityReason | null;
  readonly seenAt: number | null;
  readonly doneAt: number | null;
  readonly lastEventAt: number;
  readonly newCount: number;
}

export interface ApplyActivityEventOptions {
  readonly existing: Option.Option<ActivityItemFields>;
  readonly entry: ActivityReasonEntry;
  readonly now: number;
}

export interface RemoveActivitySourcesOptions {
  readonly existing: ActivityItemFields;
  readonly sourceKeys: ReadonlyArray<string>;
  readonly now: number;
}

export interface RemoveActivityReasonsOptions {
  readonly existing: ActivityItemFields;
  readonly reasons: ReadonlyArray<ActivityReason>;
  readonly now: number;
}

export interface ClearActivityOnActOptions {
  readonly existing: ActivityItemFields;
  readonly act: ActivityAct;
  readonly now: number;
}

const tierRank = (tier: ActivityTier) => (tier === "needsYou" ? 1 : 0);

const urgencyOf = (reason: ActivityReason) => ACTIVITY_URGENCY[reason] ?? 0;

const byStrength = Order.combineAll<ActivityReasonEntry>([
  Order.reverse(Order.mapInput(Order.number, ({ tier }) => tierRank(tier))),
  Order.reverse(Order.mapInput(Order.number, ({ reason }) => urgencyOf(reason))),
  Order.reverse(Order.mapInput(Order.number, ({ at }) => at)),
]);

const isActiveEntry = (doneAt: number | null) => (entry: ActivityReasonEntry) =>
  doneAt === null || entry.at > doneAt;

export const activeEntries = (fields: Pick<ActivityItemFields, "reasons" | "doneAt">) =>
  Array.filter(fields.reasons, isActiveEntry(fields.doneAt));

export const strongestActivityEntry = (entries: ReadonlyArray<ActivityReasonEntry>) =>
  Array.head(Array.sort(entries, byStrength));

export const placementOf = (entries: ReadonlyArray<ActivityReasonEntry>) =>
  pipe(
    Array.sort(entries, byStrength),
    Array.head,
    Option.map(
      (strongest): ActivityPlacement => ({
        tier: strongest.tier,
        reason: strongest.reason,
        reasonActorId: strongest.actorId,
        reasonAt: strongest.at,
        primaryVerb: strongest.verb,
        target: strongest.target,
        urgency: urgencyOf(strongest.reason),
      }),
    ),
  );

const capEntries = (entries: ReadonlyArray<ActivityReasonEntry>) =>
  entries.length <= ACTIVITY_ITEM_MAX_REASONS
    ? entries
    : Array.take(Array.sort(entries, byStrength), ACTIVITY_ITEM_MAX_REASONS);

const withEntries = (
  fields: ActivityItemFields,
  entries: ReadonlyArray<ActivityReasonEntry>,
): ActivityItemFields => {
  const capped = capEntries(entries);
  const placement = placementOf(activeEntries({ reasons: capped, doneAt: fields.doneAt }));

  return {
    ...fields,
    ...Option.getOrElse(placement, () => ({})),
    reasons: capped,
    sourceKeys: Array.map(capped, ({ sourceKey }) => sourceKey),
  };
};

export const freshActivityItem = (entry: ActivityReasonEntry, now: number): ActivityItemFields =>
  withEntries(
    {
      tier: entry.tier,
      reason: entry.reason,
      reasonActorId: entry.actorId,
      reasonAt: entry.at,
      primaryVerb: entry.verb,
      target: entry.target,
      urgency: urgencyOf(entry.reason),
      reasons: [],
      sourceKeys: [],
      state: "new",
      snoozedUntil: null,
      snoozeUntilReply: false,
      snoozedReason: null,
      seenAt: null,
      doneAt: null,
      lastEventAt: now,
      newCount: 1,
    },
    [entry],
  );

export const shouldWakeSnoozed = (existing: ActivityItemFields, entry: ActivityReasonEntry) => {
  if (existing.state !== "snoozed") return false;
  if (existing.snoozeUntilReply && entry.actorId !== null) return true;
  if (entry.tier !== "needsYou") return false;

  return (
    entry.reason !== existing.snoozedReason || Array.contains(ACTIVITY_WAKE_ON_REPEAT, entry.reason)
  );
};

const awake = (fields: ActivityItemFields): ActivityItemFields => ({
  ...fields,
  state: "new",
  snoozedUntil: null,
  snoozeUntilReply: false,
  snoozedReason: null,
});

const nextState = (existing: ActivityItemFields, entry: ActivityReasonEntry, now: number) => {
  const merged = Array.append(
    Array.filter(existing.reasons, ({ sourceKey }) => sourceKey !== entry.sourceKey),
    entry,
  );

  if (existing.state === "done") {
    return withEntries({ ...existing, state: "new", lastEventAt: now, newCount: 1 }, merged);
  }

  if (existing.state === "snoozed") {
    const bumped = withEntries(
      { ...existing, lastEventAt: now, newCount: existing.newCount + 1 },
      merged,
    );

    return shouldWakeSnoozed(existing, entry) ? awake(bumped) : bumped;
  }

  return withEntries(
    {
      ...existing,
      state: "new",
      lastEventAt: now,
      newCount: existing.state === "seen" ? 1 : existing.newCount + 1,
    },
    merged,
  );
};

export const applyActivityEvent = ({ existing, entry, now }: ApplyActivityEventOptions) =>
  Option.match(existing, {
    onNone: () => freshActivityItem(entry, now),
    onSome: (current) => nextState(current, entry, now),
  });

const settleAfterRemoval = (
  existing: ActivityItemFields,
  remaining: ReadonlyArray<ActivityReasonEntry>,
  now: number,
) => {
  const next = withEntries(existing, remaining);
  const live = activeEntries(next);

  if (Array.isEmptyReadonlyArray(live) && existing.state !== "done") {
    return { ...next, state: "done" as const, doneAt: now };
  }

  return next;
};

export const removeActivitySources = ({
  existing,
  sourceKeys,
  now,
}: RemoveActivitySourcesOptions) =>
  settleAfterRemoval(
    existing,
    Array.filter(existing.reasons, ({ sourceKey }) => !Array.contains(sourceKeys, sourceKey)),
    now,
  );

export const removeActivityReasons = ({ existing, reasons, now }: RemoveActivityReasonsOptions) =>
  settleAfterRemoval(
    existing,
    Array.filter(existing.reasons, ({ reason }) => !Array.contains(reasons, reason)),
    now,
  );

export const clearActivityOnAct = ({ existing, act, now }: ClearActivityOnActOptions) => {
  const cleared = ACTIVITY_ACT_CLEARS[act];
  const remaining = Array.filter(
    existing.reasons,
    ({ reason }) => !Array.contains(cleared, reason),
  );
  const stillNeedsYou = Array.some(
    activeEntries({ reasons: remaining, doneAt: existing.doneAt }),
    ({ tier }) => tier === "needsYou",
  );

  if (stillNeedsYou) return withEntries(existing, remaining);

  return { ...withEntries(existing, remaining), state: "done" as const, doneAt: now };
};

export const markActivityDone = (
  existing: ActivityItemFields,
  now: number,
): ActivityItemFields => ({
  ...existing,
  state: "done",
  doneAt: now,
  snoozedUntil: null,
  snoozeUntilReply: false,
  snoozedReason: null,
});

export const undoActivityDone = (existing: ActivityItemFields): ActivityItemFields =>
  withEntries(
    { ...existing, state: existing.seenAt === null ? "new" : "seen", doneAt: null },
    existing.reasons,
  );

export const markActivitySeen = (existing: ActivityItemFields, now: number): ActivityItemFields =>
  existing.state === "new" ? { ...existing, state: "seen", seenAt: now, newCount: 0 } : existing;

interface SnoozeActivityOptions {
  readonly until: number | null;
  readonly untilReply: boolean;
}

export const snoozeActivity = (
  existing: ActivityItemFields,
  { until, untilReply }: SnoozeActivityOptions,
): ActivityItemFields => ({
  ...existing,
  state: "snoozed",
  snoozedUntil: until,
  snoozeUntilReply: untilReply,
  snoozedReason: existing.reason,
});

export const unsnoozeActivity = (existing: ActivityItemFields): ActivityItemFields =>
  existing.state === "snoozed"
    ? { ...awake(existing), state: existing.seenAt === null ? "new" : "seen" }
    : existing;

export const isSnoozeDue = (existing: ActivityItemFields, now: number) =>
  existing.state === "snoozed" && existing.snoozedUntil !== null && existing.snoozedUntil <= now;

export const wakeActivity = (existing: ActivityItemFields): ActivityItemFields => awake(existing);
