import type { PreviewProtocol } from "@reintersect/effect/previewUrls";
import type { VercelSandboxInstance } from "@reintersect/effect/services";
import type { PreviewProbeReason } from "#ai/tools/coding/previewSchemas";
import { Duration, Effect, Match, Option, Predicate, Schedule } from "effect";

const PREVIEW_PROBE_ATTEMPTS = 8;

interface PreviewReadinessOptions {
  readonly wrapper: VercelSandboxInstance;
  readonly port: number;
  readonly protocol: PreviewProtocol;
  readonly attempts?: number;
}

const probeReason = (exitCode: number): PreviewProbeReason =>
  Match.value(exitCode).pipe(
    Match.when(28, () => "timeout" as const),
    Match.when(35, () => "tls_failed" as const),
    Match.orElse(() => "connection_refused" as const),
  );

export const previewReady = Effect.fn("codingPreview.readiness")(function* (
  options: PreviewReadinessOptions,
) {
  const attempts = options.attempts ?? PREVIEW_PROBE_ATTEMPTS;

  return yield* options.wrapper
    .executeCommand({
      command: `curl --silent --insecure --output /dev/null --max-time 2 ${options.protocol}://127.0.0.1:${options.port}/`,
      timeoutMs: 5000,
    })
    .pipe(
      Effect.flatMap(({ exitCode }) =>
        exitCode === 0
          ? Effect.succeed(Option.none<PreviewProbeReason>())
          : Effect.fail(probeReason(exitCode)),
      ),
      Effect.retry({
        while: (reason) => reason === "connection_refused" || reason === "timeout",
        schedule: Schedule.intersect(
          Schedule.spaced(Duration.millis(500)),
          Schedule.recurs(attempts - 1),
        ).pipe(Schedule.jittered),
      }),
      Effect.catchIf(
        (failure): failure is PreviewProbeReason => Predicate.isString(failure),
        (reason) => Effect.succeed(Option.some(reason)),
      ),
    );
});
