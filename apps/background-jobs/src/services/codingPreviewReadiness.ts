import type { PreviewProtocol } from "@reintersect/effect/previewUrls";
import type { VercelSandboxInstance } from "@reintersect/effect/services";
import { Duration, Effect, Schedule } from "effect";

interface PreviewReadinessOptions {
  readonly wrapper: VercelSandboxInstance;
  readonly port: number;
  readonly protocol: PreviewProtocol;
}

export const previewReady = Effect.fn("codingPreview.readiness")(function* (
  options: PreviewReadinessOptions,
) {
  return yield* options.wrapper
    .executeCommand({
      command: `curl --silent --insecure --output /dev/null --max-time 2 ${options.protocol}://127.0.0.1:${options.port}/`,
      timeoutMs: 5000,
    })
    .pipe(
      Effect.filterOrFail(
        ({ exitCode }) => exitCode === 0,
        () => "not_ready" as const,
      ),
      Effect.retry({
        while: (error) => error === "not_ready",
        schedule: Schedule.intersect(
          Schedule.spaced(Duration.millis(500)),
          Schedule.recurs(8),
        ).pipe(Schedule.jittered),
      }),
      Effect.as(true),
      Effect.catchIf(
        (error) => error === "not_ready",
        () => Effect.succeed(false),
      ),
    );
});
