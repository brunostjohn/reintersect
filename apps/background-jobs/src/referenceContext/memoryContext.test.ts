import { OpenRouterClient } from "@effect/ai-openrouter";
import { FetchHttpClient } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { AgentMemory } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { AiObservabilityDisabled } from "@reintersect/effect/services";
import { MeilisearchTest, MeilisearchTestLayer } from "@reintersect/effect/test";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  createAllDbsLayer,
  FRENS_TEAM_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Array, Effect, Layer, Option, Order, Redacted } from "effect";
import { vi } from "vitest";
import { gatherContextMemory } from "#referenceContext/memoryContext";
import { mirrorToSlack, seedConnectedCircle } from "#testFixtures/connectedCircles";

const flag = vi.hoisted(() => ({ on: true }));

vi.mock("#memory/flag", async (importOriginal) => {
  const original = await importOriginal<typeof import("#memory/flag")>();
  const { Effect: EffectRuntime } = await import("effect");

  return { ...original, memoryEnabled: () => EffectRuntime.sync(() => flag.on) };
});

const testLayer = AgentMemory.DefaultWithoutDependencies.pipe(
  Layer.provideMerge(
    Layer.mergeAll(
      createAllDbsLayer({ seed: true }),
      MeilisearchTestLayer,
      AiObservabilityDisabled,
      OpenRouterClient.layer({ apiKey: Redacted.make("test-key") }).pipe(
        Layer.provide(FetchHttpClient.layer),
      ),
    ),
  ),
);

const POST_ID = "context-memory-post";
const DECISION_ID = "context-memory-decision";
const EXTERNAL_REF = "github:reintersect/app#pull/42";
const RECORD_URL = "https://github.com/reintersect/app/pull/42";
const RECORDED_AT = new Date(Date.UTC(2026, 8, 12, 9));
const SETTLED_TEXT = "The All Hands circle ships the queue fix behind the nightly flag.";
const LONG_TEXT = `The queue fix ${"keeps retrying ".repeat(30)}`;

const OPTIONS = {
  authorMemberId: BRUNO_MEMBER_ID,
  connectedPeerId: Option.none<string>(),
  organizationId: REINTERSECT_ORG_ID,
  record: { externalRef: EXTERNAL_REF, title: "Fix the queue stall", url: RECORD_URL },
  teamId: ALL_HANDS_TEAM_ID,
  threadHead: "The digest queue stalls every night.",
  userId: BRUNO_USER_ID,
};

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

interface SeedMemoryOptions {
  readonly id: string;
  readonly provenance: Record<string, string>;
  readonly teamId: string;
  readonly text: string;
  readonly workspace?: boolean;
}

const seedMemory = Effect.fn("test.seedContextMemory")(function* ({
  id,
  provenance,
  teamId,
  text,
  workspace = false,
}: SeedMemoryOptions) {
  const db = yield* PrismaService;

  const scope = workspace
    ? { scopeKind: "workspace" as const, scopeKey: `workspace:${REINTERSECT_ORG_ID}`, teamId: null }
    : { scopeKind: "circle" as const, scopeKey: `circle:${teamId}`, teamId };

  yield* db.agentMemory.create({
    data: {
      id,
      organizationId: REINTERSECT_ORG_ID,
      ...scope,
      kind: "knowledge",
      text,
      contentHash: `${id}-hash`,
      extractionVersion: "test",
      createdAt: RECORDED_AT,
    },
  });
  yield* db.agentMemoryProvenance.create({
    data: {
      memoryId: id,
      sourceKind: "connector",
      sourceKey: `connector:${id}`,
      observedAt: RECORDED_AT,
      ...provenance,
    },
  });
});

const seedDecision = Effect.fn("test.seedContextDecision")(function* (memoryId: string) {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPost.create({
    data: {
      id: POST_ID,
      teamId: ALL_HANDS_TEAM_ID,
      authorId: BRUNO_MEMBER_ID,
      title: doc("Queue stalls"),
      content: doc("The digest queue stalls."),
    },
  });
  yield* db.teamMessageBoardPostDecisionRun.create({
    data: { id: `${DECISION_ID}-run`, postId: POST_ID, status: "published" },
  });
  yield* db.teamMessageBoardPostDecision.create({
    data: {
      id: DECISION_ID,
      postId: POST_ID,
      sourceRunId: `${DECISION_ID}-run`,
      titleText: "Ship the queue fix",
      summaryText: SETTLED_TEXT,
      document: doc(SETTLED_TEXT),
      crossable: true,
      createdAt: RECORDED_AT,
    },
  });
  yield* db.agentMemoryProvenance.create({
    data: {
      memoryId,
      sourceKind: "decision",
      sourceKey: `decision:${DECISION_ID}`,
      postId: POST_ID,
      decisionId: DECISION_ID,
      observedAt: RECORDED_AT,
    },
  });
});

const DESIGN_TEAM_ID = "context-memory-design-public";

const seedPublicCircle = Effect.fn("test.seedContextPublicCircle")(function* () {
  const db = yield* PrismaService;

  yield* db.team.create({
    data: {
      id: DESIGN_TEAM_ID,
      name: "Design",
      slug: "context-memory-design",
      emoji: "🎨",
      orgId: REINTERSECT_ORG_ID,
      visibility: "public",
      head: { create: { createdAt: new Date() } },
    },
  });
  yield* db.teamMember.create({
    data: { teamId: DESIGN_TEAM_ID, memberId: BRUNO_MEMBER_ID, role: "member", joinedAt: null },
  });
  yield* seedMemory({
    id: "mem0contextdesignref001",
    provenance: { externalRef: EXTERNAL_REF },
    teamId: DESIGN_TEAM_ID,
    text: "Design tracks the queue fix for its own digests.",
  });
});

const searchHit = (id: string) => ({
  id,
  kind: "knowledge",
  scopeKind: "circle",
  scopeKey: `circle:${ALL_HANDS_TEAM_ID}`,
  status: "current",
  text: "Indexed copy that hydration replaces",
  createdAt: Math.floor(RECORDED_AT.getTime() / 1000),
  validUntil: 4_102_444_800,
  entities: [],
  salience: "useful",
  lastUsedAt: 0,
  useCount: 0,
  _rankingScore: 0.9,
});

describe("gatherContextMemory", () => {
  it.effect(
    "puts record provenance first, adds circle retrieval and the decision behind them",
    () =>
      Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;

        flag.on = true;
        yield* seedMemory({
          id: "mem0contextbyref0000001",
          provenance: { externalRef: EXTERNAL_REF },
          teamId: ALL_HANDS_TEAM_ID,
          text: LONG_TEXT,
        });
        yield* seedMemory({
          id: "mem0contextbyurl0000001",
          provenance: { externalUrl: RECORD_URL },
          teamId: ALL_HANDS_TEAM_ID,
          text: SETTLED_TEXT,
        });
        yield* seedMemory({
          id: "mem0contextothercircle1",
          provenance: { externalRef: EXTERNAL_REF },
          teamId: FRENS_TEAM_ID,
          text: "A memory from another circle.",
        });
        yield* seedMemory({
          id: "mem0contextretrieved001",
          provenance: { externalRef: "linear:ENG-9" },
          teamId: ALL_HANDS_TEAM_ID,
          text: "Nightly digests run at two in the morning.",
        });
        yield* seedDecision("mem0contextbyurl0000001");
        yield* meilisearch.setSearchResponses([
          [searchHit("mem0contextretrieved001"), searchHit("mem0contextbyurl0000001")],
        ]);

        const context = yield* gatherContextMemory(OPTIONS);
        const filters = (yield* meilisearch.getSearchRequests).map(({ filter }) => String(filter));
        const ids = context.memories.map(({ id }) => id);

        expect(Array.sort(ids.slice(0, 2), Order.string)).toEqual([
          "mem0contextbyref0000001",
          "mem0contextbyurl0000001",
        ]);
        expect(ids).toContain("mem0contextretrieved001");
        expect(ids).not.toContain("mem0contextothercircle1");
        expect(new Set(ids).size).toBe(ids.length);
        expect(context.memories.map(({ key }) => key)).toEqual(
          ids.map((_, index) => `m${index + 1}`),
        );
        expect(context.memories.every(({ text }) => text.length <= 240)).toBe(true);
        expect(context.memories.find(({ id }) => id === "mem0contextbyref0000001")?.text).toMatch(
          /…$/u,
        );
        expect(context.memories[0]?.recordedOn).toBe("2026-09-12");
        expect(context.decisions).toEqual([
          {
            decisionId: DECISION_ID,
            key: "d1",
            outcome: SETTLED_TEXT,
            settledOn: "2026-09-12",
            title: "Ship the queue fix",
          },
        ]);
        expect(filters.length).toBeGreaterThan(0);
        expect(filters.some((filter) => filter.includes("member:"))).toBe(false);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "gathers nothing when memory is off for the workspace",
    () =>
      Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;

        flag.on = false;
        yield* seedMemory({
          id: "mem0contextbyref0000001",
          provenance: { externalRef: EXTERNAL_REF },
          teamId: ALL_HANDS_TEAM_ID,
          text: SETTLED_TEXT,
        });

        const context = yield* gatherContextMemory(OPTIONS);

        expect(context).toEqual({ decisions: [], memories: [] });
        expect(yield* meilisearch.getSearchRequests).toEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "reads only circle memory and decisions the connection carries in a connected circle",
    () =>
      Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;

        flag.on = true;
        yield* seedMemory({
          id: "mem0contextbyref0000001",
          provenance: { externalRef: EXTERNAL_REF },
          teamId: ALL_HANDS_TEAM_ID,
          text: SETTLED_TEXT,
        });
        yield* seedMemory({
          id: "mem0contextworkspace001",
          provenance: { externalRef: EXTERNAL_REF },
          teamId: ALL_HANDS_TEAM_ID,
          text: "Workspace only: the acquisition shortlist.",
          workspace: true,
        });
        yield* seedDecision("mem0contextbyref0000001");

        const circle = yield* seedConnectedCircle(ALL_HANDS_TEAM_ID);
        const connected = { ...OPTIONS, connectedPeerId: Option.some(circle.hostPeerId) };

        const unshared = yield* gatherContextMemory(connected);

        yield* mirrorToSlack({ circle, postId: POST_ID, postedAt: RECORDED_AT });

        const shared = yield* gatherContextMemory(connected);
        const connectedFilters = (yield* meilisearch.getSearchRequests).map(({ filter }) =>
          String(filter),
        );
        const open = yield* gatherContextMemory(OPTIONS);

        yield* Effect.flatMap(PrismaService, (db) =>
          db.teamMessageBoardPostDecision.update({
            where: { id: DECISION_ID },
            data: { crossable: false },
          }),
        );

        const composedOpen = yield* gatherContextMemory(connected);

        expect(unshared.memories.map(({ id }) => id)).toEqual(["mem0contextbyref0000001"]);
        expect(unshared.decisions).toEqual([]);
        expect(shared.memories.map(({ id }) => id)).toEqual(["mem0contextbyref0000001"]);
        expect(shared.decisions.map(({ decisionId }) => decisionId)).toEqual([DECISION_ID]);
        expect(connectedFilters.length).toBeGreaterThan(0);
        expect(connectedFilters.some((filter) => filter.includes("workspace:"))).toBe(false);
        expect(open.memories.map(({ id }) => id)).toContain("mem0contextworkspace001");
        expect(composedOpen.decisions).toEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "reads what a public circle remembers about the record, after this circle's own memory",
    () =>
      Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;

        flag.on = true;
        yield* seedMemory({
          id: "mem0contextbyref0000001",
          provenance: { externalRef: EXTERNAL_REF },
          teamId: ALL_HANDS_TEAM_ID,
          text: SETTLED_TEXT,
        });
        yield* seedPublicCircle();

        const context = yield* gatherContextMemory(OPTIONS);
        const filters = (yield* meilisearch.getSearchRequests).map(({ filter }) => String(filter));

        expect(context.memories.map(({ id }) => id)).toEqual([
          "mem0contextbyref0000001",
          "mem0contextdesignref001",
        ]);
        expect(filters.some((filter) => filter.includes(`circle:${DESIGN_TEAM_ID}`))).toBe(true);
        expect(
          filters.some(
            (filter) =>
              filter.includes(`circle:${ALL_HANDS_TEAM_ID}`) && !filter.includes(DESIGN_TEAM_ID),
          ),
        ).toBe(true);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "reads no public circle in a connected circle",
    () =>
      Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;

        flag.on = true;
        yield* seedPublicCircle();

        const circle = yield* seedConnectedCircle(ALL_HANDS_TEAM_ID);
        const context = yield* gatherContextMemory({
          ...OPTIONS,
          connectedPeerId: Option.some(circle.hostPeerId),
        });
        const filters = (yield* meilisearch.getSearchRequests).map(({ filter }) => String(filter));

        expect(context.memories.map(({ id }) => id)).not.toContain("mem0contextdesignref001");
        expect(filters.some((filter) => filter.includes(DESIGN_TEAM_ID))).toBe(false);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves out circle memory that only a connector sync supports in a connected circle",
    () =>
      Effect.gen(function* () {
        flag.on = true;
        yield* seedMemory({
          id: "mem0contextconnector001",
          provenance: { externalRef: EXTERNAL_REF },
          teamId: ALL_HANDS_TEAM_ID,
          text: "Acme renewal at risk, the CFO is asking for 30%.",
        });

        const circle = yield* seedConnectedCircle(ALL_HANDS_TEAM_ID);
        const connected = yield* gatherContextMemory({
          ...OPTIONS,
          connectedPeerId: Option.some(circle.hostPeerId),
        });
        const open = yield* gatherContextMemory(OPTIONS);

        expect(connected.memories).toEqual([]);
        expect(open.memories.map(({ id }) => id)).toEqual(["mem0contextconnector001"]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
