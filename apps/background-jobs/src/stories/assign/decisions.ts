import type { CascadeUnit, HeldUnitGate } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { decisionSourceKey } from "@reintersect/effect/schema";
import { gateColumns } from "@reintersect/zero/helpers";
import { Array, Effect, HashMap, HashSet, Option, pipe, Record } from "effect";
import { removedDecisionIds } from "#stories/removedDecisions";
import { heldUnderUnitGate, whenAny } from "./rows.ts";
import { reviveSources, writeSourceMoments } from "./sourceWrites.ts";

export interface DeriveDecisionSourcesOptions {
  readonly organizationId: string;
  readonly units: ReadonlyArray<CascadeUnit>;
  readonly changedAt: Date;
}

export interface RetireDecisionSourcesOptions {
  readonly organizationId: string;
  readonly unitKeys: ReadonlyArray<string>;
  readonly changedAt: Date;
}

interface HolderRow {
  readonly storyId: string;
  readonly postId: string | null;
}

interface RetireDerivedOptions {
  readonly organizationId: string;
  readonly holders: ReadonlyArray<HolderRow>;
  readonly decisionIds: ReadonlyArray<string>;
  readonly changedAt: Date;
}

interface DecisionRow {
  readonly id: string;
  readonly postId: string;
  readonly titleText: string;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

interface WantedSource {
  readonly storyId: string;
  readonly live: boolean;
  readonly unit: CascadeUnit;
  readonly decision: DecisionRow;
}

const pairKey = (storyId: string, sourceKey: string) => `${storyId}\u0000${sourceKey}`;

const momentColumns = ({ decision }: WantedSource) => ({
  momentKind: "decision" as const,
  momentTitle: decision.titleText,
  occurredAt: decision.createdAt,
  lastActivityAt: decision.updatedAt,
});

const retireDerived = Effect.fn("stories.assign.retireDerived")(function* ({
  organizationId,
  holders,
  decisionIds,
  changedAt,
}: RetireDerivedOptions) {
  const db = yield* PrismaService;

  const matches = [
    ...Array.filterMap(holders, ({ storyId, postId }) =>
      Option.map(Option.fromNullable(postId), (id) => ({ storyId, decision: { postId: id } })),
    ),
    ...Option.toArray(
      Option.map(Option.liftPredicate(decisionIds, Array.isNonEmptyReadonlyArray), (ids) => ({
        decisionId: { in: [...ids] },
      })),
    ),
  ];

  const retired = yield* Effect.when(
    db.storySource.updateMany({
      where: {
        organizationId,
        kind: "decision",
        assignedRule: "derived",
        state: "active",
        OR: matches,
      },
      data: { state: "gone", stateChangedAt: changedAt, stateChangedByMemberId: null },
    }),
    () => Array.isNonEmptyReadonlyArray(matches),
  );

  return Option.match(retired, { onNone: () => 0, onSome: ({ count }) => count });
});

export const deriveDecisionSources = Effect.fn("stories.assign.deriveDecisions")(function* ({
  organizationId,
  units,
  changedAt,
}: DeriveDecisionSourcesOptions) {
  const db = yield* PrismaService;

  const conversations = pipe(
    units,
    Array.filter(({ kind }) => kind === "conversation"),
    Array.dedupeWith((left, right) => left.unitKey === right.unitKey),
  );
  const unitsByPost = HashMap.fromIterable(
    Array.map(conversations, (unit) => [unit.sourceId, unit] as const),
  );
  const postIds = Array.map(conversations, ({ sourceId }) => sourceId);

  const holderRows = yield* whenAny(
    postIds,
    db.storySource.findMany({
      where: {
        organizationId,
        kind: "conversation",
        state: { in: ["active", "removed"] },
        postId: { in: postIds },
        story: { mergedIntoStoryId: null, archivedAt: null },
      },
      select: {
        storyId: true,
        postId: true,
        state: true,
        story: { select: { dismissedAt: true } },
      },
    }),
  );
  const [released, holders] = Array.partition(holderRows, ({ state }) => state === "active");
  const heldPostIds = Array.dedupe(
    Array.filterMap(holders, ({ postId }) => Option.fromNullable(postId)),
  );
  const posted = yield* whenAny(
    heldPostIds,
    db.teamMessageBoardPostDecision.findMany({
      where: { postId: { in: heldPostIds }, post: { team: { orgId: organizationId } } },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { id: true, postId: true, titleText: true, createdAt: true, updatedAt: true },
    }),
  );
  const removed = yield* removedDecisionIds(Array.map(posted, ({ id }) => id));

  const decisions = Array.filter(posted, ({ id }) => !HashSet.has(removed, id));
  const decisionsByPost = Array.groupBy(decisions, ({ postId }) => postId);
  const wanted = Array.flatMap(holders, ({ storyId, postId, story }) =>
    pipe(
      Option.all({
        unit: Option.flatMap(Option.fromNullable(postId), (id) => HashMap.get(unitsByPost, id)),
        held: Option.flatMap(Option.fromNullable(postId), (id) => Record.get(decisionsByPost, id)),
      }),
      Option.match({
        onNone: () => Array.empty<WantedSource>(),
        onSome: ({ unit, held }) =>
          Array.map(
            held,
            (decision): WantedSource => ({
              storyId,
              live: story.dismissedAt === null,
              unit,
              decision,
            }),
          ),
      }),
    ),
  );

  const retired = yield* retireDerived({
    organizationId,
    holders: released,
    decisionIds: HashSet.toValues(removed),
    changedAt,
  });
  const existing = yield* whenAny(
    wanted,
    db.storySource.findMany({
      where: {
        organizationId,
        OR: Array.map(wanted, ({ storyId, decision }) => ({
          storyId,
          sourceKey: decisionSourceKey(decision.id),
        })),
      },
      select: {
        id: true,
        storyId: true,
        sourceKey: true,
        state: true,
        assignedRule: true,
        gateKey: true,
        momentTitle: true,
      },
    }),
  );

  const existingByPair = HashMap.fromIterable(
    Array.map(existing, (row) => [pairKey(row.storyId, row.sourceKey), row] as const),
  );
  const [fresh, known] = Array.partition(wanted, ({ storyId, decision }) =>
    HashMap.has(existingByPair, pairKey(storyId, decisionSourceKey(decision.id))),
  );
  const touched = Array.filterMap(known, (source) =>
    Option.map(
      HashMap.get(existingByPair, pairKey(source.storyId, decisionSourceKey(source.decision.id))),
      (row) => ({ row, source }),
    ),
  );
  const revived = Array.filter(touched, ({ row }) => row.state === "gone");
  const stale = Array.filter(
    touched,
    ({ row, source }) =>
      row.state === "active" &&
      row.assignedRule === "derived" &&
      row.momentTitle !== source.decision.titleText &&
      heldUnderUnitGate(row.gateKey, source.unit),
  );

  const created = yield* Effect.when(
    db.storySource.createMany({
      data: Array.map(fresh, (source) => ({
        storyId: source.storyId,
        organizationId,
        kind: "decision" as const,
        sourceKey: decisionSourceKey(source.decision.id),
        decisionId: source.decision.id,
        state: "active" as const,
        ...gateColumns(Option.getOrNull(source.unit.gate)),
        assignedBy: "machine" as const,
        assignedRule: "derived" as const,
        ...momentColumns(source),
      })),
      skipDuplicates: true,
    }),
    () => Array.isNonEmptyReadonlyArray(fresh),
  );
  const inserted = Option.match(created, { onNone: () => 0, onSome: ({ count }) => count });

  yield* writeSourceMoments(
    Array.map(
      [
        ...stale,
        ...Array.filter(revived, ({ row, source }) => heldUnderUnitGate(row.gateKey, source.unit)),
      ],
      ({ row, source }) => ({ id: row.id, ...momentColumns(source) }),
    ),
  );

  const revivedCount = yield* reviveSources({
    changedAt,
    sources: Array.map(revived, ({ row }) => ({
      id: row.id,
      rule: "derived" as const,
      score: null,
      lastActivityAt: null,
    })),
  });

  yield* Effect.annotateCurrentSpan({
    "stories.assign.decisions.inserted": inserted,
    "stories.assign.decisions.revived": revivedCount,
    "stories.assign.decisions.retired": retired,
  });

  return {
    inserted,
    revived: revivedCount,
    retired,
    held: Array.map(
      touched,
      ({ row, source }): HeldUnitGate => ({
        gateKey: row.gateKey,
        unit: source.unit,
      }),
    ),
    storyIds: Array.dedupe(
      Array.filterMap([...fresh, ...Array.map(revived, ({ source }) => source)], (source) =>
        Option.liftPredicate(source.storyId, () => source.live),
      ),
    ),
  };
});

export const retireDecisionSources = Effect.fn("stories.assign.retireDecisions")(function* ({
  organizationId,
  unitKeys,
  changedAt,
}: RetireDecisionSourcesOptions) {
  const db = yield* PrismaService;

  const leaving = yield* whenAny(
    unitKeys,
    db.storySource.findMany({
      where: {
        organizationId,
        kind: "conversation",
        sourceKey: { in: Array.dedupe(unitKeys) },
        OR: [{ state: "active", assignedBy: "machine" }, { state: "removed" }],
      },
      select: { storyId: true, postId: true },
    }),
  );

  return yield* retireDerived({ organizationId, holders: leaving, decisionIds: [], changedAt });
});
