import type {
  MemoryNearDuplicateResult,
  MemoryRecordOperation,
  MemoryScope,
} from "@reintersect/agent-memory";
import { describe, expect, it } from "@effect/vitest";
import { AgentMemory } from "@reintersect/agent-memory";
import { MeilisearchError, MeilisearchSearchCause } from "@reintersect/effect/errors";
import { Effect, Layer, Option } from "effect";
import { applyNearDuplicates } from "#memory/nearDuplicates";

const ORGANIZATION_ID = "near-duplicates-organization";
const MEMBER_ID = "near-duplicates-member";
const EXISTING_ID = "near-duplicates-existing";
const RECORDED_AT = new Date("2026-09-15T09:00:00.000Z");

const SCOPE: MemoryScope = {
  kind: "member",
  organizationId: ORGANIZATION_ID,
  memberId: MEMBER_ID,
};

const memory = (text: string) => ({
  scope: SCOPE,
  kind: "personal" as const,
  text,
  salience: "detail" as const,
  aboutMemberId: MEMBER_ID,
  validUntil: null,
  dueAt: null,
  tag: null,
  entities: [],
  relations: [],
  provenance: [],
  extractionVersion: null,
  recordedAt: RECORDED_AT,
});

const add = (text: string): MemoryRecordOperation => ({ operation: "add", memory: memory(text) });

const supersede = (text: string, supersedesId: string): MemoryRecordOperation => ({
  operation: "supersede",
  supersedesId,
  memory: memory(text),
});

const layerFor = (
  nearDuplicates: () => Effect.Effect<ReadonlyArray<MemoryNearDuplicateResult>, MeilisearchError>,
) => Layer.succeed(AgentMemory, { nearDuplicates } as never);

const answering = (results: ReadonlyArray<MemoryNearDuplicateResult>) =>
  layerFor(() => Effect.succeed(results));

const unreachableIndex = layerFor(() =>
  Effect.fail(
    new MeilisearchError({
      cause: new MeilisearchSearchCause({
        originalError: Option.none(),
        message: "Failed to search Meilisearch indexes",
      }),
    }),
  ),
);

describe("applyNearDuplicates", () => {
  it.effect("drops a skipped add and leaves every other operation alone", () =>
    Effect.gen(function* () {
      const operations = [
        add("Bruno St John prefers short answers"),
        supersede("Devin Park owns the billing service", "billing-owner"),
        add("Mara Ellis brought Biscuit to the office"),
      ];

      const applied = yield* applyNearDuplicates({ operations, organizationId: ORGANIZATION_ID });

      expect(applied.nearSkipped).toBe(1);
      expect(applied.nearSuperseded).toBe(0);
      expect(applied.operations).toStrictEqual([operations[1], operations[2]]);
    }).pipe(
      Effect.provide(
        answering([
          { factIndex: 0, outcome: { kind: "skip", existingId: EXISTING_ID } },
          { factIndex: 1, outcome: { kind: "none" } },
        ]),
      ),
    ),
  );

  it.effect("rewrites a more specific add into a supersede of the fact it replaces", () =>
    Effect.gen(function* () {
      const operations = [add("Bruno St John ships the rewrite on 30 November 2026")];

      const applied = yield* applyNearDuplicates({ operations, organizationId: ORGANIZATION_ID });

      expect(applied.nearSuperseded).toBe(1);
      expect(applied.nearSkipped).toBe(0);
      expect(applied.operations).toStrictEqual([
        {
          operation: "supersede",
          supersedesId: EXISTING_ID,
          memory: operations[0]?.memory,
        },
      ]);
    }).pipe(
      Effect.provide(
        answering([{ factIndex: 0, outcome: { kind: "supersede", existingId: EXISTING_ID } }]),
      ),
    ),
  );

  it.effect("drops an add that restates a forgotten fact and counts it", () =>
    Effect.gen(function* () {
      const operations = [add("Bruno St John is moving flat this month")];

      const applied = yield* applyNearDuplicates({ operations, organizationId: ORGANIZATION_ID });

      expect(applied.nearForgotten).toBe(1);
      expect(applied.nearSkipped).toBe(0);
      expect(applied.operations).toStrictEqual([]);
    }).pipe(
      Effect.provide(
        answering([{ factIndex: 0, outcome: { kind: "forgotten", existingId: EXISTING_ID } }]),
      ),
    ),
  );

  it.effect("never searches when the run produced no add", () =>
    Effect.gen(function* () {
      const operations = [supersede("Devin Park owns the billing service", "billing-owner")];

      const applied = yield* applyNearDuplicates({ operations, organizationId: ORGANIZATION_ID });

      expect(applied.operations).toStrictEqual(operations);
      expect(applied.nearSkipped).toBe(0);
    }).pipe(
      Effect.provide(layerFor(() => Effect.die("The near-duplicate pass searched without an add"))),
    ),
  );

  it.effect("passes every operation through when the index is unreachable", () =>
    Effect.gen(function* () {
      const operations = [add("Bruno St John prefers short answers"), add("Biscuit is a dog")];

      const applied = yield* applyNearDuplicates({ operations, organizationId: ORGANIZATION_ID });

      expect(applied.operations).toStrictEqual(operations);
      expect(applied.nearSkipped).toBe(0);
      expect(applied.nearSuperseded).toBe(0);
    }).pipe(Effect.provide(unreachableIndex)),
  );
});
