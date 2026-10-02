import type { VercelSandboxInstance } from "@reintersect/effect/services";
import type { PreviewSummary } from "#ai/tools/coding/previewSchemas";
import { Array, Effect } from "effect";
import { PREVIEW_GATEWAY_SOCKET_PATH } from "./codingPreviewGateway";
import { shellQuote } from "./codingWorkspaceHelpers";

interface WarmPreviewOptions {
  readonly wrapper: VercelSandboxInstance;
  readonly preview: PreviewSummary;
}

const warmPreview = Effect.fn("codingPreview.warm")(
  function* ({ wrapper, preview }: WarmPreviewOptions) {
    yield* Effect.annotateCurrentSpan("preview.port", preview.port);

    const target = JSON.stringify({
      port: preview.port,
      protocol: preview.protocol,
      host: new URL(preview.url).host,
    });
    const { exitCode } = yield* wrapper.executeCommand({
      command: `curl --silent --show-error --max-time 2 --unix-socket ${shellQuote(PREVIEW_GATEWAY_SOCKET_PATH)} -X POST -H 'content-type: application/json' --data ${shellQuote(target)} http://gateway/warm`,
    });

    yield* Effect.annotateCurrentSpan("preview.warm_exit_code", exitCode);
    yield* Effect.logWarning("The preview gateway did not accept a warmup request").pipe(
      Effect.annotateLogs({ port: preview.port, exitCode }),
      Effect.when(() => exitCode !== 0),
    );
  },
  (effect, { preview }) =>
    effect.pipe(
      Effect.timeout("3 seconds"),
      Effect.catchTag(
        "TimeoutException",
        "VercelSandboxAuthenticationError",
        "VercelSandboxAccessDeniedError",
        "VercelSandboxNotFoundError",
        "VercelSandboxFileNotFoundError",
        "VercelSandboxNotDirectoryError",
        "VercelSandboxPermissionDeniedError",
        "VercelSandboxCommandNotFoundError",
        "VercelSandboxRateLimitedError",
        "VercelSandboxTimedOutError",
        "VercelSandboxConflictError",
        "VercelSandboxStreamInterruptedError",
        "VercelSandboxOperationFailedError",
        (error) =>
          Effect.logWarning("A preview warmup request could not be sent").pipe(
            Effect.annotateLogs({ port: preview.port, error: error._tag }),
          ),
      ),
    ),
);

interface WarmPreviewsOptions {
  readonly wrapper: VercelSandboxInstance;
  readonly previews: ReadonlyArray<PreviewSummary>;
}

export const warmPreviews = Effect.fn("codingPreview.warmActive")(
  ({ wrapper, previews }: WarmPreviewsOptions) =>
    Effect.forEach(
      Array.filter(previews, ({ status }) => status === "active"),
      (preview) => warmPreview({ wrapper, preview }),
      { concurrency: "unbounded", discard: true },
    ),
);
