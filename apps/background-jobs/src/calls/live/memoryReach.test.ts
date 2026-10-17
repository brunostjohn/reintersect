import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { AgentMemory } from "@reintersect/agent-memory";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { MeilisearchService } from "@reintersect/effect/services";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Layer, Option } from "effect";
import { echoGateReadsLive } from "./echoReads";
import { CIRCLE_ONLY_MEMORY_REACH, loadLiveMemoryReach } from "./memoryReach";

const TEST_TIMEOUT = { timeout: 60_000 };

const TestLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  Layer.succeed(AgentMemory, {} as never),
  Layer.succeed(MeilisearchService, {} as never),
);

const DESIGN_TEAM_ID = "live-reach-design-public";

const DESIGN_POST_ID = "live-reach-design-post";

const DESIGN_MEMORY_ID = "live-reach-design-memory";

interface RememberOptions {
  readonly scope: "circle" | "workspace";
  readonly teamId?: string;
  readonly kind?: "knowledge" | "commitment";
}

const remember = Effect.fn("test.liveReach.remember")(function* ({
  scope,
  teamId,
  kind = "knowledge",
}: RememberOptions) {
  const db = yield* PrismaService;

  const id = createId();

  yield* db.agentMemory.create({
    data: {
      id,
      organizationId: REINTERSECT_ORG_ID,
      scopeKind: scope,
      scopeKey: scope === "circle" ? `circle:${teamId}` : `workspace:${REINTERSECT_ORG_ID}`,
      teamId: scope === "circle" ? teamId : null,
      kind,
      text: `Bruno: ${kind} in ${teamId ?? "the workspace"}.`,
      contentHash: id,
      aboutMemberId: kind === "commitment" ? BRUNO_MEMBER_ID : null,
    },
  });

  return id;
});

const seedDesign = Effect.fn("test.liveReach.seedDesign")(function* () {
  const db = yield* PrismaService;

  yield* db.team.create({
    data: {
      id: DESIGN_TEAM_ID,
      name: "Design",
      slug: "live-reach-design",
      emoji: "🎨",
      orgId: REINTERSECT_ORG_ID,
      visibility: "public",
      head: { create: { createdAt: new Date() } },
    },
  });
  yield* db.teamMessageBoardPost.create({
    data: {
      id: DESIGN_POST_ID,
      teamId: DESIGN_TEAM_ID,
      authorId: BRUNO_MEMBER_ID,
      title: textDocument("Digest windows"),
      content: textDocument("Design moved its digest window."),
    },
  });
  yield* db.agentMemory.create({
    data: {
      id: DESIGN_MEMORY_ID,
      organizationId: REINTERSECT_ORG_ID,
      scopeKind: "circle",
      scopeKey: `circle:${DESIGN_TEAM_ID}`,
      teamId: DESIGN_TEAM_ID,
      kind: "decision",
      text: "Design digests new conversations on six hour windows.",
      contentHash: DESIGN_MEMORY_ID,
      provenance: {
        create: {
          sourceKind: "post",
          sourceKey: `post:${DESIGN_POST_ID}`,
          postId: DESIGN_POST_ID,
          observedAt: new Date("2026-09-01T09:00:00.000Z"),
        },
      },
    },
  });
});

const connectAllHands = Effect.fn("test.liveReach.connect")(function* () {
  const db = yield* PrismaService;

  yield* db.teamConnection.create({
    data: {
      status: "active",
      peers: {
        create: [
          {
            kind: "reintersect",
            role: "host",
            status: "active",
            teamId: ALL_HANDS_TEAM_ID,
            organizationId: REINTERSECT_ORG_ID,
            displayName: "Reintersect",
          },
          { kind: "slack", role: "peer", status: "active", displayName: "Rocicorp" },
        ],
      },
    },
  });
});

describe("loadLiveMemoryReach", () => {
  it.effect(
    "reaches the workspace's public circles from an unconnected circle",
    () =>
      Effect.gen(function* () {
        yield* seedDesign();

        const reach = yield* loadLiveMemoryReach(ALL_HANDS_TEAM_ID);

        expect(reach.connected).toBe(false);
        expect(Array.map(reach.publicScopes, ({ teamId }) => teamId)).toContain(DESIGN_TEAM_ID);
      }).pipe(Effect.provide(TestLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "reaches nothing past the circle once it is connected",
    () =>
      Effect.gen(function* () {
        yield* seedDesign();
        yield* connectAllHands();

        expect(yield* loadLiveMemoryReach(ALL_HANDS_TEAM_ID)).toStrictEqual({
          connected: true,
          publicScopes: [],
        });
      }).pipe(Effect.provide(TestLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "reads only the circle when the circle cannot be found",
    () =>
      Effect.gen(function* () {
        expect(yield* loadLiveMemoryReach("live-reach-missing")).toStrictEqual(
          CIRCLE_ONLY_MEMORY_REACH,
        );
      }).pipe(Effect.provide(TestLayer)),
    TEST_TIMEOUT,
  );
});

describe("echoGateReadsLive", () => {
  it.effect(
    "cites a public circle's source in an unconnected call, and not once the circle is connected",
    () =>
      Effect.gen(function* () {
        yield* seedDesign();

        const open = yield* echoGateReadsLive;
        const cited = yield* open.newestProvenance({
          memoryId: DESIGN_MEMORY_ID,
          teamId: ALL_HANDS_TEAM_ID,
        });

        yield* connectAllHands();

        const firewalled = yield* echoGateReadsLive;
        const hidden = yield* firewalled.newestProvenance({
          memoryId: DESIGN_MEMORY_ID,
          teamId: ALL_HANDS_TEAM_ID,
        });

        expect(Option.isSome(cited)).toBe(true);
        expect(Option.isNone(hidden)).toBe(true);
      }).pipe(Effect.provide(TestLayer)),
    TEST_TIMEOUT,
  );

  it.effect(
    "never offers a public circle's commitment to be kept, and drops the workspace's once connected",
    () =>
      Effect.gen(function* () {
        yield* seedDesign();

        const own = yield* remember({
          scope: "circle",
          teamId: ALL_HANDS_TEAM_ID,
          kind: "commitment",
        });
        const workspace = yield* remember({ scope: "workspace", kind: "commitment" });
        const elsewhere = yield* remember({
          scope: "circle",
          teamId: DESIGN_TEAM_ID,
          kind: "commitment",
        });
        const circle = {
          memberId: BRUNO_MEMBER_ID,
          organizationId: REINTERSECT_ORG_ID,
          teamId: ALL_HANDS_TEAM_ID,
        };

        const open = yield* echoGateReadsLive;
        const openIds = Array.map(yield* open.openCommitmentsFor(circle), ({ id }) => id);

        yield* connectAllHands();

        const firewalled = yield* echoGateReadsLive;
        const firewalledIds = Array.map(
          yield* firewalled.openCommitmentsFor(circle),
          ({ id }) => id,
        );

        expect(openIds).toEqual(expect.arrayContaining([own, workspace]));
        expect(openIds).not.toContain(elsewhere);
        expect(firewalledIds).toContain(own);
        expect(Array.intersection(firewalledIds, [workspace, elsewhere])).toEqual([]);
      }).pipe(Effect.provide(TestLayer)),
    TEST_TIMEOUT,
  );
});
