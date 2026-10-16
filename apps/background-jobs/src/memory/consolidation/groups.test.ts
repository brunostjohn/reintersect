import { describe, expect, it } from "@effect/vitest";
import { CALL_NOTE_TAG, COUNTERPART_TAGS } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import { gatherConsolidationGroups } from "#memory/consolidation/groups";

const ORGANIZATION_ID = "consolidation-groups-organization";
const SCOPE_KEY = "circle:consolidation-groups-team";

interface FindManyArgs {
  readonly distinct?: ReadonlyArray<string>;
  readonly where: Record<string, unknown>;
}

describe("gatherConsolidationGroups", () => {
  it.live("awaits grouping and preserves scope order and the total group limit", () =>
    Effect.gen(function* () {
      const findMany = vi.fn((args: FindManyArgs) =>
        Effect.succeed(
          args.distinct?.[0] === "scopeKey"
            ? [
                { scopeKey: SCOPE_KEY },
                { scopeKey: `workspace:${ORGANIZATION_ID}` },
                { scopeKey: "circle:not-read-after-limit" },
              ]
            : ["older", "newer"].map((id, index) => ({
                id,
                kind: "knowledge",
                salience: "useful",
                text: "The billing service runs on Railway.",
                createdAt: new Date(index * 1000),
                aboutMemberId: null,
                validUntil: null,
              })),
        ),
      );
      const groups = yield* gatherConsolidationGroups({
        maxGroups: 2,
        organizationId: ORGANIZATION_ID,
        since: new Date(0),
      }).pipe(Effect.provide(Layer.succeed(PrismaService, { agentMemory: { findMany } } as never)));

      expect(
        groups.map(({ groupId, scope, memories }) => ({
          groupId,
          scope: scope.kind,
          ids: memories.map(({ id }) => id),
        })),
      ).toStrictEqual([
        { groupId: "g0", scope: "circle", ids: ["newer", "older"] },
        { groupId: "g1", scope: "workspace", ids: ["newer", "older"] },
      ]);
      expect(findMany).toHaveBeenCalledTimes(3);
    }),
  );

  it.effect("never offers a call note or anything said by or to a counterpart for merging", () =>
    Effect.gen(function* () {
      const findMany = vi.fn((args: FindManyArgs) =>
        Effect.succeed(args.distinct?.[0] === "scopeKey" ? [{ scopeKey: SCOPE_KEY }] : []),
      );

      yield* gatherConsolidationGroups({
        maxGroups: 10,
        organizationId: ORGANIZATION_ID,
        since: new Date("2026-09-20T00:00:00.000Z"),
      }).pipe(Effect.provide(Layer.succeed(PrismaService, { agentMemory: { findMany } } as never)));

      const candidateReads = findMany.mock.calls
        .map(([args]) => args)
        .filter(({ distinct }) => distinct === undefined);

      expect(candidateReads).toHaveLength(1);
      expect(candidateReads[0]?.where).toMatchObject({
        scopeKey: SCOPE_KEY,
        OR: [{ tag: null }, { tag: { notIn: [CALL_NOTE_TAG, ...COUNTERPART_TAGS] } }],
      });
    }),
  );
});
