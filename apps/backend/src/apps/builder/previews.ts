import type { AppVersionPublication } from "#apps/registry/types";
import { CurrentReintersectAppDeveloper } from "@reintersect/api/apps";
import { RedisClientService, rememberAgentPreview } from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Effect, Option } from "effect";

export const rememberAgentDeploy = Effect.fn("apps.builder.rememberDeploy")(function* ({
  version,
}: AppVersionPublication) {
  const developer = yield* CurrentReintersectAppDeveloper;
  const redis = yield* Effect.serviceOption(RedisClientService);

  if (developer.kind !== "agent" || version.status !== "Preview") return;

  yield* Option.match(redis, {
    onNone: () =>
      Effect.logWarning("Could not remember the agent's preview deploy without Redis", {
        versionId: version.id,
      }),
    onSome: (client) =>
      rememberAgentPreview({
        conversationId: developer.conversationId,
        versionId: version.id,
      }).pipe(
        Effect.provideService(RedisClientService, client),
        logAndIgnoreFailure({
          label: "Could not remember the agent's preview deploy",
          context: { versionId: version.id },
        }),
      ),
  });
});
