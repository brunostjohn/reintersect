import type { ApplyAssignment, ApplyCascadeOptions, CascadeUnit } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { ParsedStoryGate, parseStoryGate, type StoryGate } from "@reintersect/effect/schema";
import { gateColumns } from "@reintersect/zero/helpers";
import { Array, Clock, Duration, Effect, HashMap, Match, Option, pipe } from "effect";
import { refreshStoryParticipants } from "#stories/participants";
import { requestRegateQuietly } from "#stories/regate/requests";
import { deriveDecisionSources, retireDecisionSources } from "./decisions.ts";
import { syncSourceMoments } from "./moments.ts";
import { foldIntoProfiles } from "./profiles.ts";
import { heldUnitGates, regatesOf } from "./regates.ts";
import { whenAny } from "./rows.ts";
import { refreshSourceActivity, reviveSources } from "./sourceWrites.ts";

const FRESH_SOURCES_TRANSACTION_TIMEOUT = Duration.seconds(30);

const pairKey = (storyId: string, sourceKey: string) => `${storyId}\u0000${sourceKey}`;

const NO_DM_MEMBERS = { dmMemberAId: null, dmMemberBId: null };

const dmMembers = (gate: Option.Option<StoryGate>) =>
  Option.match(gate, {
    onNone: () => NO_DM_MEMBERS,
    onSome: (storyGate) =>
      ParsedStoryGate.$match(parseStoryGate(storyGate), {
        Pair: ({ memberAId, memberBId }) => ({ dmMemberAId: memberAId, dmMemberBId: memberBId }),
        Circle: () => NO_DM_MEMBERS,
        AgentChat: () => NO_DM_MEMBERS,
        Member: () => NO_DM_MEMBERS,
      }),
  });

const sourceColumns = (unit: CascadeUnit) =>
  Match.value(unit.kind).pipe(
    Match.when("conversation", () => ({ postId: unit.sourceId })),
    Match.when("call", () => ({ callId: unit.sourceId })),
    Match.when("decision", () => ({ decisionId: unit.sourceId })),
    Match.when("agentChat", () => ({ agentConversationId: unit.sourceId })),
    Match.when("codingSession", () => ({ codingSessionId: unit.sourceId })),
    Match.when("dmWindow", () => ({ dmFirstMessageId: unit.sourceId, ...dmMembers(unit.gate) })),
    Match.exhaustive,
  );

const unitGateColumns = (unit: CascadeUnit) => gateColumns(Option.getOrNull(unit.gate));

interface InsertFreshSourcesOptions {
  readonly organizationId: string;
  readonly fresh: ReadonlyArray<ApplyAssignment>;
}

const insertFreshSources = Effect.fn("stories.assign.insertFresh")(function* ({
  organizationId,
  fresh,
}: InsertFreshSourcesOptions) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(fresh)) return { inserted: 0, profiled: 0 };

  const freshByPair = HashMap.fromIterable(
    Array.map(
      fresh,
      (assignment) => [pairKey(assignment.storyId, assignment.unit.unitKey), assignment] as const,
    ),
  );

  return yield* db.$transaction(
    Effect.gen(function* () {
      const inserted = yield* db.storySource.createManyAndReturn({
        data: Array.map(fresh, ({ storyId, unit, rule, score }) => ({
          storyId,
          organizationId,
          kind: unit.kind,
          sourceKey: unit.unitKey,
          ...sourceColumns(unit),
          ...unitGateColumns(unit),
          assignedBy: "machine" as const,
          assignedRule: rule,
          score,
          state: "active" as const,
          occurredAt: unit.startedAt,
          lastActivityAt: unit.lastActivityAt,
        })),
        skipDuplicates: true,
        select: { storyId: true, sourceKey: true },
      });
      const profiled = yield* foldIntoProfiles(
        Array.filterMap(inserted, ({ storyId, sourceKey }) =>
          pipe(
            HashMap.get(freshByPair, pairKey(storyId, sourceKey)),
            Option.flatMap(({ unit }) => unit.embedding),
            Option.map((vector) => ({ storyId, vector, weight: 1 })),
          ),
        ),
      );

      return { inserted: inserted.length, profiled };
    }),
    { timeout: Duration.toMillis(FRESH_SOURCES_TRANSACTION_TIMEOUT) },
  );
});

export const writeCascade = Effect.fn("stories.assign.apply")(function* ({
  organizationId,
  assignments,
  refreshed,
  gone,
}: ApplyCascadeOptions) {
  const db = yield* PrismaService;

  const changedAt = new Date(yield* Clock.currentTimeMillis);
  const pending = Array.dedupeWith(
    assignments,
    (left, right) => left.storyId === right.storyId && left.unit.unitKey === right.unit.unitKey,
  );

  const refreshedRows = yield* whenAny(
    refreshed,
    db.storySource.findMany({
      where: {
        organizationId,
        sourceKey: { in: Array.map(refreshed, ({ unitKey }) => unitKey) },
        state: "active",
      },
      select: { sourceKey: true, gateKey: true },
    }),
  );

  yield* refreshSourceActivity({ organizationId, units: refreshed });

  const retired = yield* retireDecisionSources({ organizationId, unitKeys: gone, changedAt });
  const goneRows = yield* Effect.when(
    db.storySource.updateMany({
      where: {
        organizationId,
        sourceKey: { in: Array.dedupe(gone) },
        state: "active",
        assignedBy: "machine",
      },
      data: { state: "gone", stateChangedAt: changedAt, stateChangedByMemberId: null },
    }),
    () => Array.isNonEmptyReadonlyArray(gone),
  );
  const existing = yield* whenAny(
    pending,
    db.storySource.findMany({
      where: {
        organizationId,
        OR: Array.map(pending, ({ storyId, unit }) => ({ storyId, sourceKey: unit.unitKey })),
      },
      select: { id: true, storyId: true, sourceKey: true, state: true, gateKey: true },
    }),
  );

  const existingByPair = HashMap.fromIterable(
    Array.map(existing, (row) => [pairKey(row.storyId, row.sourceKey), row] as const),
  );
  const [fresh, known] = Array.partition(pending, ({ storyId, unit }) =>
    HashMap.has(existingByPair, pairKey(storyId, unit.unitKey)),
  );
  const kept = Array.filterMap(known, (assignment) =>
    pipe(
      HashMap.get(existingByPair, pairKey(assignment.storyId, assignment.unit.unitKey)),
      Option.filter(({ state }) => state !== "removed"),
      Option.map((row) => ({ row, assignment })),
    ),
  );

  const placed = yield* insertFreshSources({ organizationId, fresh });
  const revived = yield* reviveSources({
    changedAt,
    sources: Array.filterMap(kept, ({ row, assignment: { unit, rule, score } }) =>
      Option.liftPredicate(
        { id: row.id, rule, score, lastActivityAt: unit.lastActivityAt },
        () => row.state === "gone",
      ),
    ),
  });

  const touched = [...refreshed, ...Array.map(pending, ({ unit }) => unit)];

  yield* syncSourceMoments({ organizationId, units: touched });

  const derived = yield* deriveDecisionSources({ organizationId, units: touched, changedAt });
  const regates = yield* regatesOf({
    organizationId,
    held: [
      ...heldUnitGates(refreshedRows, refreshed),
      ...Array.map(kept, ({ row, assignment }) => ({
        gateKey: row.gateKey,
        unit: assignment.unit,
      })),
      ...derived.held,
    ],
  });

  yield* refreshStoryParticipants({
    organizationId,
    storyIds: [...Array.map(pending, ({ storyId }) => storyId), ...derived.storyIds],
    sourceKeys: [...Array.map(refreshed, ({ unitKey }) => unitKey), ...gone],
  });

  return {
    inserted: placed.inserted,
    revived,
    gone: Option.match(goneRows, { onNone: () => 0, onSome: ({ count }) => count }),
    profiled: placed.profiled,
    decisions: {
      inserted: derived.inserted,
      revived: derived.revived,
      retired: retired + derived.retired,
    },
    decisionStoryIds: derived.storyIds,
    regates,
  };
});

export const applyCascade = Effect.fn("stories.assign.applyCascade")(
  (options: ApplyCascadeOptions) =>
    writeCascade(options).pipe(
      Effect.tap(({ regates }) => Effect.forEach(regates, requestRegateQuietly, { discard: true })),
    ),
);
