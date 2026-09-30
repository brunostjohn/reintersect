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
