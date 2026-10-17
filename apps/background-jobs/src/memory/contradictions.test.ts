import type { MemoryContradictionWrite, MemoryRecordResult } from "@reintersect/agent-memory";
import { describe, expect, it } from "@effect/vitest";
import { AgentMemory } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { PosthogService } from "@reintersect/effect/services/posthog";
import { Effect, Layer, Option } from "effect";
import { qualifyingContradictions, recordExtractionContradictions } from "#memory/contradictions";

const CONVERSATION_ID = "contradictions-conversation";
const OWNER = {
  memberId: "contradictions-member",
  orgId: "contradictions-organization",
  userId: "contradictions-user",
};

const CORE_PREVIOUS_ID = "contradictions-core-previous";
const USEFUL_PREVIOUS_ID = "contradictions-useful-previous";

const recorded = (
  superseded: MemoryRecordResult["superseded"] = [
    { previousId: CORE_PREVIOUS_ID, newId: "contradictions-core-new" },
    { previousId: USEFUL_PREVIOUS_ID, newId: "contradictions-useful-new" },
  ],
): MemoryRecordResult => ({
  added: [],
  superseded,
  skippedDuplicate: 0,
  blockedByForget: 0,
  droppedSecret: 0,
  supersedeRaced: 0,
  touchedScopes: [],
});

interface FindManyArgs {
  readonly where: {
    readonly id: { readonly in: ReadonlyArray<string> };
    readonly memberId: string;
    readonly organizationId: string;
    readonly salience: string;
    readonly scopeKind: string;
  };
}

const testLayer = (
  queries: Array<FindManyArgs["where"]> = [],
  written: Array<ReadonlyArray<MemoryContradictionWrite>> = [],
) =>
  Layer.mergeAll(
    Layer.succeed(PosthogService, {} as never),
    Layer.succeed(PrismaService, {
      agentMemory: {
        findMany: ({ where }: FindManyArgs) =>
          Effect.sync(() => {
            queries.push(where);

            return where.id.in.filter((id) => id === CORE_PREVIOUS_ID).map((id) => ({ id }));
          }),
      },
    } as never),
    Layer.succeed(AgentMemory, {
      contradictions: {
        record: (rows: ReadonlyArray<MemoryContradictionWrite>) =>
          Effect.sync(() => {
            written.push(rows);

            return rows.length;
          }),
      },
    } as never),
  );

describe("qualifyingContradictions", () => {
  it.effect("keeps only the core member-scope supersessions of a private conversation", () => {
    const queries: Array<FindManyArgs["where"]> = [];

    return Effect.gen(function* () {
      const rows = yield* qualifyingContradictions({
        conversationId: CONVERSATION_ID,
        owner: Option.some(OWNER),
        privateConversation: true,
        recorded: recorded(),
      });

      expect(rows).toStrictEqual([
        {
          conversationId: CONVERSATION_ID,
          memberId: OWNER.memberId,
          newMemoryId: "contradictions-core-new",
          organizationId: OWNER.orgId,
          previousMemoryId: CORE_PREVIOUS_ID,
        },
      ]);
      expect(queries[0]).toMatchObject({
        memberId: OWNER.memberId,
        organizationId: OWNER.orgId,
        salience: "core",
        scopeKind: "member",
      });
    }).pipe(Effect.provide(testLayer(queries)));
  });

  it.effect("keeps nothing out of a shared conversation, without an owner or a supersession", () =>
    Effect.gen(function* () {
      const shared = yield* qualifyingContradictions({
        conversationId: CONVERSATION_ID,
        owner: Option.some(OWNER),
        privateConversation: false,
        recorded: recorded(),
      });
      const ownerless = yield* qualifyingContradictions({
        conversationId: CONVERSATION_ID,
        owner: Option.none(),
        privateConversation: true,
        recorded: recorded(),
      });
      const unchanged = yield* qualifyingContradictions({
        conversationId: CONVERSATION_ID,
        owner: Option.some(OWNER),
        privateConversation: true,
        recorded: recorded([]),
      });

      expect([shared, ownerless, unchanged]).toStrictEqual([[], [], []]);
    }).pipe(Effect.provide(testLayer())),
  );
});

describe("recordExtractionContradictions", () => {
  it.effect("stores the qualifying rows and nothing without an owner", () => {
    const written: Array<ReadonlyArray<MemoryContradictionWrite>> = [];

    return Effect.gen(function* () {
      const stored = yield* recordExtractionContradictions({
        conversationId: CONVERSATION_ID,
        owner: Option.some(OWNER),
        privateConversation: true,
        recorded: recorded(),
      });
      const ownerless = yield* recordExtractionContradictions({
        conversationId: CONVERSATION_ID,
        owner: Option.none(),
        privateConversation: true,
        recorded: recorded(),
      });

      expect(stored).toBe(1);
      expect(ownerless).toBe(0);
      expect(
        written.map((rows) => rows.map(({ previousMemoryId }) => previousMemoryId)),
      ).toStrictEqual([[CORE_PREVIOUS_ID]]);
    }).pipe(Effect.provide(testLayer([], written)));
  });
});
