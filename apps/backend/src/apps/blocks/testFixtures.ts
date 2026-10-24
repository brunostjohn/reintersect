import type { ReintersectAppManifestEncoded } from "@reintersect/api/apps";
import { RateLimiter } from "@effect/experimental";
import { Headers } from "@effect/platform";
import { createId } from "@paralleldrive/cuid2";
import { ReintersectAppManifestSchema } from "@reintersect/api/apps";
import { DmExtrasSchedulingLive, IntegrationBlockUiLive } from "@reintersect/background-jobs";
import { TestLayer as BackgroundJobsTestLayer } from "@reintersect/background-jobs/test";
import { ALL_HANDS_TEAM_ID, PrismaService } from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import {
  AppInteractiveDeliveries,
  AppTokenIssuer,
  IntegrationBlockAssetStore,
  type IntegrationBlockNotification,
  IntegrationBlockNotifier,
} from "@reintersect/effect/services";
import {
  AiObservabilityTestLayer,
  AppSecretsEncryptionTestLayer,
  MeilisearchTestLayer,
  RecentActivityTestLayer,
  S3TestLayer,
} from "@reintersect/effect/test";
import {
  documentNode,
  makeIntegrationBlockNode,
  textDocument,
} from "@reintersect/tiptap/isomorphic";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Layer, Option, Ref, Schema } from "effect";
import { FABIA_CTX, runMutator } from "#__test__/index";
import {
  actingAs,
  MEMBER,
  seedRegistryApp,
  seedRegistryInstall,
  testManifest,
} from "#apps/registry/testFixtures";
import { CircleChatFlagCache } from "#circleChat/flag";
import { CircleChatStructuringScheduler } from "#circleChat/scheduling";
import { postServerMutators } from "#mutations/server/post";
import { IntegrationBlocksRPCLive } from "./handlers";
import { IntegrationBlocksRPC } from "./rpc";

export const BLOCK_TYPE = "go-no-go";

const hints = { readOnly: false, destructive: false, idempotent: false };

export const blocksManifest = (overrides: Partial<ReintersectAppManifestEncoded> = {}) =>
  testManifest({
    scopes: ["blocks:write", "notifications:write"],
    events: ["block.created", "block.removed"],
    blocks: [
      {
        type: BLOCK_TYPE,
        title: "Go or no go",
        insertable: true,
        reopenable: true,
        props: {
          type: "object",
          properties: { question: { type: "string", minLength: 1 } },
          required: ["question"],
        },
        state: { type: "object", properties: { status: { type: "string" } } },
        inputs: { vote: { kind: "choice", values: ["go", "no"] } },
        sections: [],
        actions: [
          {
            name: "decide",
            args: { type: "object", properties: { verdict: { type: "string" } } },
            input: { type: "object", properties: { note: { type: "string", maxLength: 20 } } },
            hints,
            scopes: [],
            agent: true,
          },
          { name: "secret", hints, scopes: [], agent: false },
        ],
      },
    ],
    ...overrides,
  });

const text = (value: string) => ({ type: "uiText", content: [{ type: "text", text: value }] });

const button = (label: string, ref: string) => ({
  type: "uiButton",
  attrs: { buttonType: "action", label, action: { ref } },
});

export const goNoGoRender = (status: string) => ({
  tree: {
    type: "uiBlock",
    attrs: { catalog: 1, summary: `Ship it? ${status}` },
    content: [
      text(`Status ${status}`),
      {
        type: "uiChoiceGroup",
        attrs: {
          input: "i:vote",
          label: "Vote",
          appearance: "list",
          scope: "viewer",
          results: "host",
        },
        content: [
          { type: "uiChoice", attrs: { value: "go", label: "Go" } },
          { type: "uiChoice", attrs: { value: "no", label: "No" } },
        ],
      },
      {
        type: "uiRow",
        attrs: { audience: { kind: "creator" } },
        content: [text("Only the creator sees this"), button("Secret", "a1")],
      },
      { type: "uiActions", content: [button("Decide", "a0")] },
    ],
  },
  actions: { a0: { name: "decide", args: { verdict: "go" } }, a1: { name: "secret" } },
});

export interface FakeAppCall {
  readonly type: "block.insert" | "block.render" | "block.action" | "select.search";
  readonly installId: string;
  readonly actorMemberId?: string;
  readonly data: unknown;
}

export type FakeActionReply = (data: unknown) => Effect.Effect<unknown, unknown>;

export class FakeApp extends Effect.Service<FakeApp>()("@reintersect/backend/test/FakeApp", {
  effect: Effect.gen(function* () {
    const calls = yield* Ref.make<ReadonlyArray<FakeAppCall>>([]);
    const notifications = yield* Ref.make<ReadonlyArray<IntegrationBlockNotification>>([]);

    const action = yield* Ref.make<FakeActionReply>(() =>
      Effect.succeed({ state: { status: "decided" }, ...goNoGoRender("decided") }),
    );
    const insert = yield* Ref.make<FakeActionReply>(() =>
      Effect.succeed({ state: { status: "open" }, ...goNoGoRender("open") }),
    );
    const render = yield* Ref.make<FakeActionReply>(() => Effect.succeed(goNoGoRender("rendered")));

    return { calls, action, insert, render, notifications };
  }),
}) {}

const completed = (result: unknown) =>
  Effect.succeed({ _tag: "Completed" as const, deliveryId: createId(), result });

const FakeDeliveriesLive = Layer.effect(
  AppInteractiveDeliveries,
  Effect.gen(function* () {
    const fake = yield* FakeApp;

    const record = (type: FakeAppCall["type"]) => (options: Omit<FakeAppCall, "type">) =>
      Ref.update(fake.calls, (all) => [...all, { ...options, type }]);

    return {
      blockInsert: (options: Omit<FakeAppCall, "type">) =>
        record("block.insert")(options).pipe(
          Effect.andThen(Ref.get(fake.insert)),
          Effect.flatMap((reply) => reply(options.data)),
          Effect.flatMap(completed),
        ),
      blockRender: (options: Omit<FakeAppCall, "type">) =>
        record("block.render")(options).pipe(
          Effect.andThen(Ref.get(fake.render)),
          Effect.flatMap((reply) => reply(options.data)),
          Effect.flatMap(completed),
        ),
      blockAction: (options: Omit<FakeAppCall, "type"> & { readonly data: unknown }) =>
        record("block.action")(options).pipe(
          Effect.andThen(Ref.get(fake.action)),
          Effect.flatMap((reply) => reply(options.data)),
          Effect.flatMap(completed),
        ),
      selectSearch: (options: Omit<FakeAppCall, "type">) =>
        record("select.search")(options).pipe(
          Effect.andThen(completed({ options: [{ value: "a", label: "A" }] })),
        ),
    } as never;
  }),
);

const FakeNotifierLive = Layer.effect(
  IntegrationBlockNotifier,
  Effect.map(FakeApp, ({ notifications }) => ({
    send: (sent: ReadonlyArray<IntegrationBlockNotification>) =>
      Ref.update(notifications, (all) => [...all, ...sent]),
  })),
);

const FakeTokensLive = Layer.succeed(AppTokenIssuer, {
  issueInteractionToken: () =>
    Effect.succeed({ token: "reiint_test", expiresAt: new Date("2026-10-04T12:15:00Z") }),
} as never);

const FakeAssetsLive = Layer.succeed(IntegrationBlockAssetStore, {
  store: ({ url }) =>
    Effect.succeed(url.includes("broken") ? Option.none() : Option.some("asset_1")),
});

export const BlocksTestLayer = Layer.mergeAll(
  FakeDeliveriesLive,
  FakeNotifierLive,
  FakeTokensLive,
  FakeAssetsLive,
  IntegrationBlockUiLive,
  RateLimiter.layer.pipe(Layer.provide(RateLimiter.layerStoreMemory)),
  CircleChatFlagCache.Default,
  DmExtrasSchedulingLive,
  Layer.succeed(CircleChatStructuringScheduler, {
    schedule: () => Effect.void,
    steerRun: () => Effect.void,
  }),
).pipe(
  Layer.provideMerge(FakeApp.Default),
  Layer.provideMerge(
    Layer.mergeAll(
      createAllDbsLayer({ seed: true }),
      BackgroundJobsTestLayer,
      AiObservabilityTestLayer,
      AppSecretsEncryptionTestLayer,
      MeilisearchTestLayer,
      RecentActivityTestLayer,
      S3TestLayer,
    ),
  ),
);

export const seedBlocksApp = Effect.fn("test.seedBlocksApp")(function* (
  manifest = blocksManifest(),
) {
  const db = yield* PrismaService;

  const app = yield* seedRegistryApp({ slug: `blocks-${createId().slice(0, 10)}` });
  const version = yield* db.appVersion.create({
    data: {
      appId: app.id,
      number: 1,
      manifest: yield* Schema.encode(ReintersectAppManifestSchema)(manifest),
      manifestHash: `manifest-${createId()}`,
      accessDigest: "access-digest",
      status: "Published",
      createdVia: "Member",
    },
    select: { id: true },
  });
  const install = yield* seedRegistryInstall({
    appId: app.id,
    versionId: version.id,
    kind: "Workspace",
    scopes: manifest.scopes,
  });

  return { appId: app.id, installId: install.id };
});

export const insertHandler = IntegrationBlocksRPC.accessHandler("InsertIntegrationBlock").pipe(
  Effect.provide(IntegrationBlocksRPCLive),
);
export type Member = typeof MEMBER;

export const insertAs = (member: Member, installId: string, circleId = ALL_HANDS_TEAM_ID) =>
  Effect.flatMap(insertHandler.pipe(Effect.provide(actingAs(member))), (insert) =>
    insert(
      {
        installId,
        blockType: BLOCK_TYPE,
        props: { question: "Ship it?" },
        target: { kind: "circle", circleId },
      },
      Headers.empty,
    ),
  );

export const postWithBlock = Effect.fn("test.postWithBlock")(function* (
  attrs: Parameters<typeof makeIntegrationBlockNode>[0],
) {
  const postId = `blocks-test-${createId().slice(0, 8)}`;
  const now = Date.now();

  yield* runMutator(postServerMutators.create, {
    args: {
      id: postId,
      title: textDocument("Blocks test"),
      content: documentNode([makeIntegrationBlockNode(attrs)]),
      teamSlug: "all-hands",
      createdAt: now,
      eventId: createUlid(now),
    },
    ctx: FABIA_CTX,
  });

  return postId;
});

export const placedBlock = Effect.gen(function* () {
  const { appId, installId } = yield* seedBlocksApp();
  const inserted = yield* insertAs(MEMBER, installId);
  const postId = yield* postWithBlock(inserted.attrs);

  return { appId, installId, postId, blockId: inserted.attrs.blockId };
});
