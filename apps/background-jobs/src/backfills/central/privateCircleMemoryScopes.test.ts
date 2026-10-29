import type {
  BackfillCursor,
  BackfillScope,
  BackfillTarget,
  JsonObject,
  ProcessBackfillOptions,
} from "./types";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { AgentMemory } from "@reintersect/agent-memory";
import { BRUNO_MEMBER_ID, REINTERSECT_ORG_ID } from "@reintersect/database";
import { Array, Effect } from "effect";
import { seedConversation } from "#circleChat/proactive/testFixtures";
import {
  circleScope,
  fromPost,
  NarrowingTestLayer,
  retirementRequests,
  scopeKeyOf,
  seedMemory,
  WORKSPACE,
  WORKSPACE_KEY,
} from "#memory/sourceNarrowing/testFixtures";
import {
  ACCESS_TEST_TIMEOUT,
  PRIVATE_CIRCLE_ID,
  PUBLIC_CIRCLE_ID,
  seedAccessWorld,
  TIE_B_CIRCLE_ID,
} from "#stories/access/testFixtures";
import { PrivateCircleMemoryScopesBackfill } from "./privateCircleMemoryScopes";

const CUTOFF = new Date("2099-01-01T00:00:00.000Z");

const REINTERSECT_ONLY: BackfillScope = { kind: "workspaces", workspaceIds: [REINTERSECT_ORG_ID] };

const processRequest = (
  teamId: string,
  checkpoint: JsonObject | null = null,
): ProcessBackfillOptions => ({
  scope: REINTERSECT_ONLY,
  cutoff: CUTOFF,
  parameters: {},
  target: { kind: "circle", id: teamId, workspaceIds: [REINTERSECT_ORG_ID], attributes: {} },
  checkpoint,
  itemId: createId(),
  runId: createId(),
});

interface DiscoveryState {
  readonly cursor: BackfillCursor | null;
  readonly items: ReadonlyArray<BackfillTarget>;
  readonly done: boolean;
}

const NOTHING_DISCOVERED: DiscoveryState = { cursor: null, items: [], done: false };

const discoverAll = Effect.iterate(NOTHING_DISCOVERED, {
  while: ({ done }) => !done,
  body: ({ cursor, items }) =>
    Effect.map(
      PrivateCircleMemoryScopesBackfill.discover({
        scope: REINTERSECT_ONLY,
        cutoff: CUTOFF,
        cursor,
        parameters: {},
      }),
      (page): DiscoveryState => ({
        cursor: page.nextCursor,
        items: [...items, ...page.items],
        done: page.nextCursor === null,
      }),
    ),
});

describe("PrivateCircleMemoryScopesBackfill", () => {
  it.effect(
    "discovers the private circles of the workspaces in scope",
    () =>
      Effect.gen(function* () {
        yield* seedAccessWorld;

        const { items } = yield* discoverAll;
        const ids = Array.map(items, ({ id }) => id);

        expect(ids).toContain(PRIVATE_CIRCLE_ID);
        expect(ids).not.toContain(PUBLIC_CIRCLE_ID);
        expect(items).toContainEqual({
          kind: "circle",
          id: PRIVATE_CIRCLE_ID,
          workspaceIds: [REINTERSECT_ORG_ID],
          attributes: {},
        });
      }).pipe(Effect.provide(NarrowingTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "narrows a private circle's workspace facts to it, retires what no circle fits, and reruns clean",
    () =>
      Effect.gen(function* () {
        const agentMemory = yield* AgentMemory;

        yield* seedAccessWorld;

        const privatePost = yield* seedConversation(PRIVATE_CIRCLE_ID);
        const austinPost = yield* seedConversation(TIE_B_CIRCLE_ID);
        const publicPost = yield* seedConversation(PUBLIC_CIRCLE_ID);

        yield* seedMemory({
          id: "backfill-private-workspace",
          scope: WORKSPACE,
          provenance: [fromPost(privatePost)],
        });
        yield* seedMemory({
          id: "backfill-private-circle",
          scope: circleScope(PRIVATE_CIRCLE_ID),
          provenance: [fromPost(privatePost)],
        });
        yield* seedMemory({
          id: "backfill-private-member",
          scope: { kind: "member", organizationId: REINTERSECT_ORG_ID, memberId: BRUNO_MEMBER_ID },
          provenance: [fromPost(privatePost)],
        });
        yield* seedMemory({
          id: "backfill-unfit",
          scope: WORKSPACE,
          provenance: [fromPost(privatePost), fromPost(austinPost)],
        });
        yield* seedMemory({
          id: "backfill-public-workspace",
          scope: WORKSPACE,
          provenance: [fromPost(publicPost)],
        });

        const first = yield* PrivateCircleMemoryScopesBackfill.process(
          processRequest(PRIVATE_CIRCLE_ID),
        );
        const publicCircle = yield* PrivateCircleMemoryScopesBackfill.process(
          processRequest(PUBLIC_CIRCLE_ID),
        );

        expect(first).toStrictEqual({ status: "succeeded", metrics: { narrowed: 1, retired: 1 } });
        expect(publicCircle).toStrictEqual({ status: "skipped", reason: "not_private" });
        expect(yield* scopeKeyOf("backfill-private-workspace")).toBe(`circle:${PRIVATE_CIRCLE_ID}`);
        expect(yield* scopeKeyOf("backfill-private-circle")).toBe(`circle:${PRIVATE_CIRCLE_ID}`);
        expect(yield* scopeKeyOf("backfill-private-member")).toBe(`member:${BRUNO_MEMBER_ID}`);
        expect(yield* scopeKeyOf("backfill-public-workspace")).toBe(WORKSPACE_KEY);
        expect(yield* retirementRequests).toStrictEqual([["backfill-unfit"]]);

        const resumed = yield* PrivateCircleMemoryScopesBackfill.process(
          processRequest(PRIVATE_CIRCLE_ID, {
            after: "backfill-private-workspace",
            narrowed: 4,
            retired: 2,
          }),
        );

        yield* agentMemory.retractMemories({
          organizationId: REINTERSECT_ORG_ID,
          memoryIds: ["backfill-unfit"],
        });

        const rerun = yield* PrivateCircleMemoryScopesBackfill.process(
          processRequest(PRIVATE_CIRCLE_ID),
        );

        expect(resumed).toStrictEqual({
          status: "succeeded",
          metrics: { narrowed: 4, retired: 3 },
        });
        expect(rerun).toStrictEqual({ status: "succeeded", metrics: { narrowed: 0, retired: 0 } });
      }).pipe(Effect.provide(NarrowingTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "skips a circle outside the run's scope",
    () =>
      Effect.gen(function* () {
        yield* seedAccessWorld;

        const result = yield* PrivateCircleMemoryScopesBackfill.process({
          ...processRequest(PRIVATE_CIRCLE_ID),
          scope: { kind: "workspaces", workspaceIds: ["another-workspace"] },
        });

        expect(result).toStrictEqual({ status: "skipped", reason: "missing_or_out_of_scope" });
      }).pipe(Effect.provide(NarrowingTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );
});
