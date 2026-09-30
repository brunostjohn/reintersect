import type { KeptProvenance } from "./kept";
import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Exit } from "effect";
import { MemoryNotFoundError } from "#errors";
import { markKept } from "./kept";

const CALL_ID = "call0keptmemorystore0001";
const COMMITMENT_ID = "mem0keptcommitment000001";
const DECISION_ID = "mem0keptdecision00000001";
const KEPT_AT = new Date("2026-09-24T10:05:00.000Z");
const QUOTE = "I've sent the vendor contract over.";

const testLayer = createAllDbsLayer({ seed: true });

const ORG_MEMORIES = { where: { organizationId: REINTERSECT_ORG_ID } };

const PROVENANCE: KeptProvenance = {
  source: {
    sourceKind: "call",
    callId: CALL_ID,
    postId: ALL_HANDS_DISCUSSION_POST_ID,
    transcriptVersion: 1,
    segment: { id: "segment-7", seq: 7, startMs: 65_000 },
  },
  authorMemberId: BRUNO_MEMBER_ID,
  observedAt: KEPT_AT,
  quote: QUOTE,
};

const seedMemory = Effect.fn("kept.test.seedMemory")(function* (
  id: string,
  kind: "commitment" | "decision",
) {
  const db = yield* PrismaService;

  yield* db.agentMemory.create({
    data: {
      id,
      organizationId: REINTERSECT_ORG_ID,
      scopeKind: "circle",
      scopeKey: `circle:${ALL_HANDS_TEAM_ID}`,
      teamId: ALL_HANDS_TEAM_ID,
      kind,
      text: "Bruno: Send the vendor contract.",
      salience: "useful",
      aboutMemberId: BRUNO_MEMBER_ID,
      contentHash: id,
      extractionVersion: "test",
    },
    select: { id: true },
  });
});

const seedFixtures = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.call.create({
    data: {
      id: CALL_ID,
      organizationId: REINTERSECT_ORG_ID,
      teamId: ALL_HANDS_TEAM_ID,
      postId: ALL_HANDS_DISCUSSION_POST_ID,
      createdById: BRUNO_MEMBER_ID,
      status: "live",
      shareToken: `${CALL_ID}-share`,
      roomName: `call_${CALL_ID}`,
      startedAt: new Date("2026-09-24T10:00:00.000Z"),
    },
    select: { id: true },
  });
  yield* seedMemory(COMMITMENT_ID, "commitment");
  yield* seedMemory(DECISION_ID, "decision");
});

describe("markKept", () => {
  it.effect(
    "marks the open commitment kept and cites the fulfilment quote without a new memory",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedFixtures;

        const before = yield* db.agentMemory.count(ORG_MEMORIES);
        const kept = yield* markKept({
          keptAt: KEPT_AT,
          memoryId: COMMITMENT_ID,
          organizationId: REINTERSECT_ORG_ID,
          provenance: PROVENANCE,
        });
        const row = yield* db.agentMemory.findUniqueOrThrow({
          where: { id: COMMITMENT_ID },
          select: { keptAt: true, supersededAt: true },
        });
        const links = yield* db.agentMemoryProvenance.findMany({
          where: { memoryId: COMMITMENT_ID },
          select: {
            sourceKind: true,
            sourceKey: true,
            callId: true,
            callSegmentSeq: true,
            callSegmentStartMs: true,
            quote: true,
            observedAt: true,
            authorMemberId: true,
          },
        });

        expect(kept).toStrictEqual({ memoryId: COMMITMENT_ID });
        expect(row).toStrictEqual({ keptAt: KEPT_AT, supersededAt: null });
        expect(yield* db.agentMemory.count(ORG_MEMORIES)).toBe(before);
        expect(links).toStrictEqual([
          {
            sourceKind: "call",
            sourceKey: `call:${CALL_ID}:v1:s7`,
            callId: CALL_ID,
            callSegmentSeq: 7,
            callSegmentStartMs: 65_000,
            quote: QUOTE,
            observedAt: KEPT_AT,
            authorMemberId: BRUNO_MEMBER_ID,
          },
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "refuses a commitment already kept and anything that is not a commitment",
    () =>
      Effect.gen(function* () {
        yield* seedFixtures;

        const options = {
          keptAt: KEPT_AT,
          organizationId: REINTERSECT_ORG_ID,
          provenance: PROVENANCE,
        };

        yield* markKept({ ...options, memoryId: COMMITMENT_ID });

        const again = yield* Effect.exit(markKept({ ...options, memoryId: COMMITMENT_ID }));
        const decision = yield* Effect.exit(markKept({ ...options, memoryId: DECISION_ID }));

        expect(again).toStrictEqual(
          Exit.fail(
            new MemoryNotFoundError({
              memoryId: COMMITMENT_ID,
              message: "That memory is not a current open commitment.",
            }),
          ),
        );
        expect(decision).toStrictEqual(
          Exit.fail(
            new MemoryNotFoundError({
              memoryId: DECISION_ID,
              message: "That memory is not a current open commitment.",
            }),
          ),
        );
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
