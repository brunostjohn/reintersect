import type { IntegrationBlockTree } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect, Exit, Layer, Option, Ref } from "effect";
import { systemAppIdOf } from "#services/apps/registry/systemApp";
import { IntegrationBlockAssetStore } from "./assets";
import { IntegrationBlockRenderInvalidError } from "./errors";
import { insertAgentBlock } from "./insertAgentBlock";
import { IntegrationBlockUi } from "./ui";

const ORG = "org_1";

interface Row {
  readonly id: string;
  readonly [key: string]: unknown;
}

interface World {
  readonly apps: ReadonlyArray<Row>;
  readonly versions: ReadonlyArray<Row>;
  readonly installs: ReadonlyArray<Row>;
  readonly blocks: ReadonlyArray<Row>;
}

const EMPTY_WORLD: World = { apps: [], versions: [], installs: [], blocks: [] };

const metricsTree = (summary: string): IntegrationBlockTree => ({
  type: "uiBlock",
  attrs: { catalog: 1, summary },
  content: [
    {
      type: "uiMetrics",
      content: [{ type: "uiMetric", attrs: { label: "Open", value: 3 } }],
    },
  ],
});

const insertSkippingDuplicates =
  (world: Ref.Ref<World>, key: keyof World) =>
  ({ data }: { readonly data: ReadonlyArray<Row> }) =>
    Ref.modify(world, (current) => {
      const fresh = data.filter((row) => !current[key].some(({ id }) => id === row.id));

      return [{ count: fresh.length }, { ...current, [key]: [...current[key], ...fresh] }];
    });

const prismaFor = (world: Ref.Ref<World>) =>
  Layer.succeed(PrismaService, {
    $transaction: <A, E, R>(effect: Effect.Effect<A, E, R>) => effect,
    app: { createMany: insertSkippingDuplicates(world, "apps") },
    appVersion: { createMany: insertSkippingDuplicates(world, "versions") },
    appInstall: { createMany: insertSkippingDuplicates(world, "installs") },
    integrationBlockActionRef: { createMany: () => Effect.succeed({ count: 0 }) },
    integrationBlock: {
      create: ({ data }: { readonly data: Row }) =>
        Ref.update(world, (current) => ({ ...current, blocks: [...current.blocks, data] })).pipe(
          Effect.as({ id: data.id }),
        ),
    },
  } as never);

const uiLayer = Layer.succeed(IntegrationBlockUi, {
  validate: (json) => {
    const tree = json as IntegrationBlockTree;

    return tree.content.length === 0
      ? Effect.fail(
          new IntegrationBlockRenderInvalidError({
            reason: "invalidContent",
            path: ["content"],
            message: "A block needs content",
          }),
        )
      : Effect.succeed(tree);
  },
  actionRefs: () => [],
  text: (tree) => `text of ${tree.attrs.summary}`,
  actionArgsMaxBytes: 2048,
});

const assetsLayer = Layer.succeed(IntegrationBlockAssetStore, {
  store: () => Effect.succeedNone,
});

const insert = (world: Ref.Ref<World>, blockId: string, tree: IntegrationBlockTree) =>
  insertAgentBlock({
    organizationId: ORG,
    blockId,
    blockType: "stats",
    tree,
    summary: tree.attrs.summary,
    title: "Key numbers",
    host: { kind: "reply", circleId: "circle_1" },
    creatorMemberId: Option.some("member_1"),
  }).pipe(Effect.provide(Layer.mergeAll(prismaFor(world), uiLayer, assetsLayer)));

describe("insertAgentBlock", () => {
  it.effect("creates the system app and install once and stores every block", () =>
    Effect.gen(function* () {
      const world = yield* Ref.make(EMPTY_WORLD);

      const first = yield* insert(world, "block_1", metricsTree("Open work"));
      const second = yield* insert(world, "block_2", metricsTree("Closed work"));
      const { apps, versions, installs, blocks } = yield* Ref.get(world);

      expect(first).toEqual({
        id: "block_1",
        appId: systemAppIdOf(ORG),
        installId: systemAppIdOf(ORG),
        blockType: "stats",
        title: "Key numbers",
        summary: "Open work",
      });
      expect(second.appId).toBe(first.appId);
      expect(apps).toEqual([
        expect.objectContaining({
          id: systemAppIdOf(ORG),
          name: "Reintersect",
          organizationId: ORG,
          system: true,
        }),
      ]);
      expect(versions).toHaveLength(1);
      expect(installs).toEqual([
        expect.objectContaining({ kind: "Workspace", status: "Active", organizationId: ORG }),
      ]);
      expect(blocks).toEqual([
        expect.objectContaining({
          id: "block_1",
          appId: systemAppIdOf(ORG),
          teamId: "circle_1",
          treeText: "text of Open work",
          summary: "Open work",
          createdByMemberId: "member_1",
          insertSource: "Agent",
        }),
        expect.objectContaining({ id: "block_2", summary: "Closed work" }),
      ]);
    }),
  );

  it.effect("stores the given summary on the tree", () =>
    Effect.gen(function* () {
      const world = yield* Ref.make(EMPTY_WORLD);

      yield* insertAgentBlock({
        organizationId: ORG,
        blockId: "block_1",
        blockType: "stats",
        tree: metricsTree("Old summary"),
        summary: "New summary",
        title: "Key numbers",
        host: { kind: "reply", circleId: "circle_1" },
        creatorMemberId: Option.none(),
      }).pipe(Effect.provide(Layer.mergeAll(prismaFor(world), uiLayer, assetsLayer)));

      const { blocks } = yield* Ref.get(world);

      expect(blocks[0]).toMatchObject({
        summary: "New summary",
        tree: { attrs: { summary: "New summary" } },
        createdByMemberId: null,
      });
    }),
  );

  it.effect("rejects an invalid tree before writing anything", () =>
    Effect.gen(function* () {
      const world = yield* Ref.make(EMPTY_WORLD);

      const exit = yield* Effect.exit(
        insert(world, "block_1", {
          type: "uiBlock",
          attrs: { catalog: 1, summary: "x" },
          content: [],
        }),
      );

      expect(Exit.isFailure(exit)).toBe(true);
      expect(yield* Ref.get(world)).toEqual(EMPTY_WORLD);
    }),
  );

  it.effect("refuses interactive nodes because agent blocks are display-only", () =>
    Effect.gen(function* () {
      const world = yield* Ref.make(EMPTY_WORLD);

      const error = yield* Effect.flip(
        insert(world, "block_1", {
          type: "uiBlock",
          attrs: { catalog: 1, summary: "Vote" },
          content: [{ type: "uiActions", content: [{ type: "uiButton", attrs: { label: "Go" } }] }],
        }),
      );

      expect(error).toMatchObject({
        _tag: "IntegrationBlockRenderInvalidError",
        reason: "invalidContent",
      });
      expect((yield* Ref.get(world)).blocks).toEqual([]);
    }),
  );
});
