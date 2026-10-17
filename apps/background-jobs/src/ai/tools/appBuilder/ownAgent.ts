import type { HarnessSandboxSession } from "@reintersect/effect/services";
import type { AppBuilderSandboxAccess, AppBuilderUser } from "./types";
import { RedisClientService } from "@reintersect/effect/services";
import { Effect, Option, Ref, Scope } from "effect";
import { brokerSandboxAppBuilderAccess, sandboxAppBuilderEnvironment } from "./broker";
import { loadAppBuilderTools } from "./toolset";

export interface AppBuilderSandboxAccessOptions {
  readonly user: AppBuilderUser;
  readonly conversationId: string;
}

export const makeAppBuilderSandboxAccess = Effect.fn("ai.appBuilder.sandboxAccess")(function* ({
  user,
  conversationId,
}: AppBuilderSandboxAccessOptions) {
  const redis = yield* RedisClientService;
  const scope = yield* Effect.scope;

  const rules = yield* Ref.make(Option.none<HarnessSandboxSession>());

  return {
    environment: sandboxAppBuilderEnvironment(conversationId),
    rules,
    install: (wrapper) =>
      brokerSandboxAppBuilderAccess({ wrapper, user, conversationId, rules }).pipe(
        Effect.provideService(RedisClientService, redis),
        Scope.extend(scope),
        Effect.unlessEffect(Effect.map(Ref.get(rules), Option.isSome)),
        Effect.asVoid,
      ),
  } satisfies AppBuilderSandboxAccess;
});

export interface OwnAgentAppBuilderOptions extends AppBuilderSandboxAccessOptions {
  readonly codingEnabled: boolean;
}

export const loadOwnAgentAppBuilder = Effect.fn("ai.appBuilder.ownAgent")(function* ({
  user,
  conversationId,
  codingEnabled,
}: OwnAgentAppBuilderOptions) {
  const loaded = yield* loadAppBuilderTools({
    user,
    conversationId,
    agentKind: "reintersect",
    codingSandbox: codingEnabled,
    mode: "attended",
  });
  const sandbox = yield* Effect.if(loaded.enabled, {
    onTrue: () => makeAppBuilderSandboxAccess({ user, conversationId }).pipe(Effect.asSome),
    onFalse: () => Effect.succeed(Option.none<AppBuilderSandboxAccess>()),
  });

  return {
    enabled: loaded.enabled,
    tools: loaded.tools,
    instructions: loaded.instructions,
    sandbox,
  };
});
