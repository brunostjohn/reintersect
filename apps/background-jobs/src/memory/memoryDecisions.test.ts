import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  createAllDbsLayer,
  FRENS_TEAM_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Effect, HashMap, Option } from "effect";
import { memoryDecisionsInCircle } from "#memory/memoryDecisions";

const SETTLED_AT = new Date(Date.UTC(2026, 8, 12, 9));
const MEMORY_ID = "mem0memorydecisions0001";

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

interface SeedDecisionOptions {
  readonly id: string;
  readonly teamId: string;
}

const seedDecision = Effect.fn("test.seedMemoryDecision")(function* ({
  id,
  teamId,
}: SeedDecisionOptions) {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPost.create({
    data: {
      id: `${id}-post`,
      teamId,
      authorId: BRUNO_MEMBER_ID,
      title: doc("Digest windows"),
      content: doc("Which digest window?"),
    },
  });
  yield* db.teamMessageBoardPostDecisionRun.create({
    data: { id: `${id}-run`, postId: `${id}-post`, status: "published" },
  });
  yield* db.teamMessageBoardPostDecision.create({
    data: {
      id,
      postId: `${id}-post`,
      sourceRunId: `${id}-run`,
      titleText: `Title of ${id}`,
      summaryText: `Outcome of ${id}`,
      document: doc(`Outcome of ${id}`),
      createdAt: SETTLED_AT,
    },
  });
  yield* db.agentMemoryProvenance.create({
    data: {
      memoryId: MEMORY_ID,
      sourceKind: "decision",
      sourceKey: `decision:${id}`,
      postId: `${id}-post`,
      decisionId: id,
      observedAt: SETTLED_AT,
    },
  });
});

const seedMemory = Effect.fn("test.seedDecisionMemory")(function* () {
  const db = yield* PrismaService;

  yield* db.agentMemory.create({
    data: {
      id: MEMORY_ID,
      organizationId: REINTERSECT_ORG_ID,
      scopeKind: "workspace",
      scopeKey: `workspace:${REINTERSECT_ORG_ID}`,
      kind: "decision",
      text: "Digests run on four hour windows.",
      contentHash: "memory-decisions-hash",
      extractionVersion: "test",
    },
  });
});

describe("memoryDecisionsInCircle", () => {
  it.effect(
    "maps a memory to the settled decision it came from in the circle only",
    () =>
      Effect.gen(function* () {
        yield* seedMemory();
        yield* seedDecision({ id: "decision-in-circle", teamId: ALL_HANDS_TEAM_ID });
        yield* seedDecision({ id: "decision-elsewhere", teamId: FRENS_TEAM_ID });

        const decisions = yield* memoryDecisionsInCircle({
          memoryIds: [MEMORY_ID],
          teamId: ALL_HANDS_TEAM_ID,
        });

        expect(HashMap.size(decisions)).toBe(1);
        expect(Option.getOrThrow(HashMap.get(decisions, MEMORY_ID))).toMatchObject({
          decisionId: "decision-in-circle",
          outcome: "Outcome of decision-in-circle",
          postId: "decision-in-circle-post",
          settledAt: SETTLED_AT,
          title: "Title of decision-in-circle",
        });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "returns an empty map without querying when no memories are given",
    () =>
      Effect.gen(function* () {
        const decisions = yield* memoryDecisionsInCircle({
          memoryIds: [],
          teamId: ALL_HANDS_TEAM_ID,
        });

        expect(HashMap.isEmpty(decisions)).toBe(true);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});
