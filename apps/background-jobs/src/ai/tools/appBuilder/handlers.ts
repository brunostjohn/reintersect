import type { Toolkit } from "@effect/ai";
import type { ShowAppPreviewOutput } from "@reintersect/database/agentTranscript";
import type { AppVersionRequest } from "./types";
import { Effect, Option } from "effect";
import { withSafeToolFailure } from "#ai/tools/lib";
import { AppBuilderTurn } from "./context";
import { proposeAppPublish } from "./publishRequest";
import { AppBuilderToolkit } from "./tools";
import { tryAppPreview } from "./tryPreview";
import { environmentUrl, loadOwnedVersion, playgroundUrl } from "./versions";

export const showAppPreview = Effect.fn("ai.appBuilder.showPreview")(function* ({
  appId,
  versionId,
}: AppVersionRequest) {
  const { user } = yield* AppBuilderTurn;

  const owned = yield* loadOwnedVersion({ user, appId, versionId });

  return Option.match(owned, {
    onNone: (): ShowAppPreviewOutput => ({ status: "failed", reason: "not-found" }),
    onSome: (version): ShowAppPreviewOutput =>
      version.status === "Preview"
        ? {
            status: "ready",
            appId,
            appName: version.app.name,
            versionId,
            versionNumber: version.number,
            playgroundUrl: playgroundUrl(appId, versionId),
            environmentUrl: environmentUrl(appId),
          }
        : { status: "failed", reason: "not-preview" },
  });
});

export const AppBuilderToolkitLive = AppBuilderToolkit.toLayer(
  Effect.succeed({
    ShowAppPreview: (request) => withSafeToolFailure(showAppPreview(request)),
    TryAppPreview: (request) =>
      withSafeToolFailure(
        Effect.flatMap(AppBuilderTurn, (turn) => tryAppPreview({ ...request, turn })),
      ),
    ProposeAppPublish: (request) =>
      withSafeToolFailure(
        Effect.flatMap(AppBuilderTurn, ({ user, conversationId }) =>
          proposeAppPublish({ ...request, user, conversationId }),
        ),
      ),
  } satisfies Toolkit.HandlersFrom<(typeof AppBuilderToolkit)["tools"]>),
);
