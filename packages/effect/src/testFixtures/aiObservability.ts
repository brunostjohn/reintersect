import { ConfigProvider, Effect, Layer } from "effect";
import {
  AiObservability,
  type AiTraceInit,
  makeAiTraceContext,
  provideAiTrace,
} from "#services/aiObservability/index";
import { PosthogTestLayer } from "#testFixtures/posthog";

const testConfigProvider = ConfigProvider.fromMap(
  new Map([
    ["POSTHOG_AI_PRIVACY_MODE", "false"],
    ["POSTHOG_AI_SOURCE", "local"],
  ]),
).pipe(ConfigProvider.orElse(() => ConfigProvider.fromEnv()));

export const AiObservabilityTestLayer = AiObservability.Default.pipe(
  Layer.provide(Layer.setConfigProvider(testConfigProvider)),
  Layer.provideMerge(PosthogTestLayer),
);

export const testAiTraceInit = (overrides: Partial<AiTraceInit> = {}): AiTraceInit => ({
  name: "test_trace",
  traceId: "trace-test",
  distinctId: "user-test",
  groups: { organization: "org-test" },
  sessionId: "session-test",
  ...overrides,
});

export const provideTestAiTrace =
  (overrides: Partial<AiTraceInit> = {}) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.flatMap(
      makeAiTraceContext({ ...testAiTraceInit(overrides), defaultSource: "local" }),
      (trace) => provideAiTrace(trace)(effect),
    );
