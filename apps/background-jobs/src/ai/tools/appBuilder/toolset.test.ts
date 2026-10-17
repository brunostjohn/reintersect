import { describe, expect, it } from "@effect/vitest";
import { BRUNO_MEMBER_ID, BRUNO_USER_ID, REINTERSECT_ORG_ID } from "@reintersect/database";
import {
  AppInteractiveDeliveries,
  HostedRepositories,
  IntegrationBlockAssetStore,
  IntegrationBlockUi,
  RedisClientService,
} from "@reintersect/effect/services";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { ConfigProvider, Effect, Layer, Option, Record } from "effect";
import { APP_BUILDER_LLMS_URL, APP_BUILDER_SKILL_PATH, APP_BUILDER_TOOL_NAMES } from "./constants";
import { loadAppBuilderTools } from "./toolset";

const TURN = {
  user: { memberId: BRUNO_MEMBER_ID, userId: BRUNO_USER_ID, orgId: REINTERSECT_ORG_ID },
  conversationId: "builder-chat",
  agentKind: "claudeCode" as const,
  codingSandbox: true,
  mode: "attended" as const,
};

const UnusedServices = Layer.mergeAll(
  Layer.succeed(RedisClientService, {} as never),
  Layer.succeed(AppInteractiveDeliveries, {} as never),
  Layer.succeed(IntegrationBlockUi, {} as never),
  Layer.succeed(IntegrationBlockAssetStore, {} as never),
  Layer.succeed(HostedRepositories, {} as never),
);

const TestLayer = Layer.merge(createAllDbsLayer({ seed: true }), UnusedServices);

describe("loadAppBuilderTools", () => {
  it.effect("offers the builder tools and points new sessions at the skill and docs", () =>
    Effect.gen(function* () {
      const loaded = yield* loadAppBuilderTools(TURN);
      const instructions = Option.getOrThrow(loaded.instructions);

      expect(loaded.enabled).toBe(true);
      expect(Record.keys(loaded.tools).sort()).toEqual([...APP_BUILDER_TOOL_NAMES].sort());
      expect(instructions).toContain(APP_BUILDER_SKILL_PATH);
      expect(instructions).toContain(APP_BUILDER_LLMS_URL);
      expect(instructions).toContain("TryAppPreview");
      expect(instructions).toContain("changesConnectedTools");
      expect(instructions).not.toMatch(/\u2014|\bRei\b/u);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("tells the agent to keep the app's source in a repository and never start over", () =>
    Effect.gen(function* () {
      const loaded = yield* loadAppBuilderTools(TURN);
      const instructions = Option.getOrThrow(loaded.instructions);

      expect(instructions).toContain(
        "you must call CreateHostedRepository with kind AppSource, the appId and the project folder as path",
      );
      expect(instructions).toContain("ListHostedRepositories");
      expect(instructions).toContain("CloneHostedRepository");
      expect(instructions).toContain("PullHostedRepository");
      expect(instructions).toContain("PushHostedRepository");
      expect(instructions).toContain("Never rebuild an app from scratch when it has a repository");
      expect(instructions).toContain("sourceRepository as null");
      expect(instructions).toContain("githubFix.url");
      expect(instructions).toContain("reintersect.toml");
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("offers the own agent the same tools when its turn has a coding sandbox", () =>
    Effect.gen(function* () {
      const loaded = yield* loadAppBuilderTools({ ...TURN, agentKind: "reintersect" });

      expect(Record.keys(loaded.tools).sort()).toEqual([...APP_BUILDER_TOOL_NAMES].sort());
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("offers nothing while the integrations flag is off", () =>
    Effect.gen(function* () {
      const loaded = yield* loadAppBuilderTools(TURN);

      expect(loaded.tools).toEqual({});
      expect(loaded.instructions).toEqual(Option.none());
    }).pipe(
      Effect.provide(TestLayer),
      Effect.withConfigProvider(ConfigProvider.fromJson({ IN_PLAYWRIGHT: "true" })),
    ),
  );
});
