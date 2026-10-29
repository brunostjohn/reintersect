import type { PostHogTelemetryOptions } from "@reintersect/effect/ai";
import type { Telemetry } from "ai";
import { makePostHogTelemetry } from "@reintersect/effect/ai";
import { Effect, Ref, Runtime } from "effect";
import { withAiPrivacyWhen } from "#ai/discordPrivacy";

export interface WriterTelemetryOptions {
  readonly telemetry: PostHogTelemetryOptions;
  readonly privateReads: Ref.Ref<boolean>;
}

export const makeWriterTelemetry = Effect.fn("stories.write.telemetry")(function* ({
  telemetry,
  privateReads,
}: WriterTelemetryOptions) {
  const runtime = yield* Effect.runtime<never>();

  const shared: Telemetry = yield* makePostHogTelemetry(telemetry);
  const sealed: Telemetry = yield* makePostHogTelemetry(telemetry).pipe(withAiPrivacyWhen(true));
  const current = () => (Runtime.runSync(runtime)(Ref.get(privateReads)) ? sealed : shared);

  return {
    onStepStart: (event) => current().onStepStart?.(event),
    onLanguageModelCallStart: (event) => current().onLanguageModelCallStart?.(event),
    onLanguageModelCallEnd: (event) => current().onLanguageModelCallEnd?.(event),
    onToolExecutionEnd: (event) => current().onToolExecutionEnd?.(event),
    onAbort: (event) => current().onAbort?.(event),
    onError: (event) => current().onError?.(event),
  } satisfies Telemetry;
});
