import { describe, expect, it } from "@effect/vitest";
import { AgentMemory, MemoryRepositoryAccessAllowAll } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import {
  Composio,
  CurrentUser,
  Integrations,
  PosthogService,
  RedisClientService,
  WorkspaceIntegrations,
} from "@reintersect/effect/services";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import { loadAgentTurnContext } from "#ai/agentTurnContext";
import { CodingEnvironmentVariables } from "#services/codingEnvironmentVariables";

const CHAT_ID = "agent-turn-context-conversation";
const SECRET_VALUE = "hunter2-super-secret";
const USER = { memberId: "member-1", orgId: "organization-1", userId: "user-1" };

vi.mock("#ai/dualComposio/wrap", async () => {
  const { Effect: EffectRuntime } = await import("effect");

  return { buildDualComposioTools: () => EffectRuntime.succeed({}) };
});

vi.mock("#services/conversationPrivacy", async () => {
  const { Effect: EffectRuntime } = await import("effect");

  return { loadConversationPrivacy: () => EffectRuntime.succeed(true) };
});

vi.mock("#services/memberFavourites", async () => {
  const { Effect: EffectRuntime } = await import("effect");

  return {
    loadMemberFavourites: () =>
      EffectRuntime.succeed({ circles: [], conversations: [], people: [] }),
  };
});

vi.mock("#services/memoryContext", async () => {
  const { Effect: EffectRuntime } = await import("effect");

  return {
    loadMemoryContext: () =>
      EffectRuntime.succeed({
        allowedScopes: [],
        circleLabels: new Map(),
        participantMemberIds: [],
        profiles: {
          circles: [],
          member: { name: "Bruno", summary: `Deploys with ${SECRET_VALUE} on hand.` },
          repositories: [],
        },
        repositories: [],
      }),
  };
});

const listedNames: string[] = [];

const testLayer = Layer.mergeAll(
  Layer.succeed(PosthogService, { isFeatureEnabled: () => Effect.succeed(true) } as never),
  MemoryRepositoryAccessAllowAll,
  Layer.succeed(AgentMemory, {} as never),
  Layer.succeed(Composio, { create: () => Effect.succeed({}) } as never),
  Layer.succeed(RedisClientService, {} as never),
  Layer.succeed(PrismaService, {
    workspaceIntegration: { findUnique: () => Effect.succeed(null) },
  } as never),
  Layer.succeed(Integrations, { ensureFreshForMember: () => Effect.succeed([]) } as never),
  Layer.succeed(WorkspaceIntegrations, { ensureFreshForOrg: () => Effect.succeed([]) } as never),
  Layer.succeed(CodingEnvironmentVariables, {
    effective: () => Effect.succeed({ sensitiveValues: [SECRET_VALUE] }),
    listNames: (personalAvailable: boolean) =>
      Effect.sync(() => {
        listedNames.push(String(personalAvailable));

        return ["DEPLOY_TOKEN"];
      }),
  } as never),
);

describe("loadAgentTurnContext", () => {
  it.effect("redacts the memory block with the sensitive values when coding is off", () =>
    Effect.gen(function* () {
      const runtime = yield* Effect.runtime();

      listedNames.length = 0;

      const context = yield* loadAgentTurnContext({
        codingEnabled: false,
        chatId: CHAT_ID,
        user: USER,
        runtime,
      }).pipe(Effect.provideService(CurrentUser, USER));

      expect(context.sensitiveValues).toEqual([SECRET_VALUE]);
      expect(context.promptSuffix).not.toContain(SECRET_VALUE);
      expect(context.promptSuffix).not.toContain("DEPLOY_TOKEN");
      expect(listedNames).toEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("still lists the environment variable names when coding is on", () =>
    Effect.gen(function* () {
      const runtime = yield* Effect.runtime();

      listedNames.length = 0;

      const context = yield* loadAgentTurnContext({
        codingEnabled: true,
        chatId: CHAT_ID,
        user: USER,
        runtime,
      }).pipe(Effect.provideService(CurrentUser, USER));

      expect(context.sensitiveValues).toEqual([SECRET_VALUE]);
      expect(context.promptSuffix).toContain("DEPLOY_TOKEN");
      expect(context.promptSuffix).not.toContain(SECRET_VALUE);
      expect(listedNames).toEqual(["true"]);
    }).pipe(Effect.provide(testLayer)),
  );
});
