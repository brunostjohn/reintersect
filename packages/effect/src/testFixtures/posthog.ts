import type {
  FeatureFlagEvaluations as BaseFeatureFlagEvaluations,
  EventMessage,
} from "posthog-node";
import { Context, Effect, Layer, Option } from "effect";
import {
  PosthogCaptureCause,
  PosthogError,
  PosthogEvaluateFlagsCause,
  PosthogGroupIdentifyCause,
  PosthogIdentifyCause,
} from "#errors/index";
import { type GroupIdentifyMessage, type IdentifyMessage, PosthogService } from "#services/index";
import { FeatureFlagEvaluations } from "#services/posthog/flagEvaluations";

export class PosthogTest extends Context.Tag("@reintersect/effect/testFixtures/posthog")<
  PosthogTest,
  {
    getCaptureAttempts: Effect.Effect<EventMessage[]>;
    getCapturedEvents: Effect.Effect<EventMessage[]>;
    getGroupIdentifyAttempts: Effect.Effect<GroupIdentifyMessage[]>;
    getIdentifies: Effect.Effect<IdentifyMessage[]>;
    getGroupIdentifies: Effect.Effect<GroupIdentifyMessage[]>;
    getIdentifyAttempts: Effect.Effect<IdentifyMessage[]>;
    failCaptures: Effect.Effect<void>;
    failIdentifies: Effect.Effect<void>;
    failFeatureFlags: Effect.Effect<void>;
    failGroupIdentifies: Effect.Effect<void>;
    resetFailures: Effect.Effect<void>;
    setFeatureFlags: (flags: Readonly<Record<string, boolean | string>>) => Effect.Effect<void>;
  }
>() {}

interface PosthogTestStateService {
  fixture: Context.Tag.Service<PosthogTest>;
  pushCapturedEvent: (props: EventMessage) => void;
  pushCaptureAttempt: (props: EventMessage) => void;
  pushGroupIdentifyAttempt: (props: GroupIdentifyMessage) => void;
  pushGroupIdentify: (props: GroupIdentifyMessage) => void;
  pushIdentifyAttempt: (props: IdentifyMessage) => void;
  pushIdentify: (props: IdentifyMessage) => void;
  shouldFailCaptures: () => boolean;
  shouldFailIdentifies: () => boolean;
  shouldFailGroupIdentifies: () => boolean;
  shouldFailFeatureFlags: () => boolean;
  getFeatureFlags: () => Readonly<Record<string, boolean | string>> | undefined;
}

class PosthogTestState extends Context.Tag("@reintersect/effect/testFixtures/PosthogTestState")<
  PosthogTestState,
  PosthogTestStateService
>() {}

const makePosthogTest = Effect.sync(() => {
  const capturedEvents = [] as EventMessage[];
  const captureAttempts = [] as EventMessage[];
  const identifies = [] as IdentifyMessage[];
  const identifyAttempts = [] as IdentifyMessage[];
  const groupIdentifies = [] as GroupIdentifyMessage[];
  const groupIdentifyAttempts = [] as GroupIdentifyMessage[];
  let shouldFailCaptures = false;
  let shouldFailIdentifies = false;
  let shouldFailGroupIdentifies = false;
  let featureFlags: Readonly<Record<string, boolean | string>> | undefined;
  let shouldFailFeatureFlags = false;

  const fixture = {
    failCaptures: Effect.sync(() => {
      shouldFailCaptures = true;
    }),
    failGroupIdentifies: Effect.sync(() => {
      shouldFailGroupIdentifies = true;
    }),
    failFeatureFlags: Effect.sync(() => {
      shouldFailFeatureFlags = true;
    }),
    failIdentifies: Effect.sync(() => {
      shouldFailIdentifies = true;
    }),
    getCaptureAttempts: Effect.sync(() => [...captureAttempts]),
    getCapturedEvents: Effect.sync(() => [...capturedEvents]),
    getGroupIdentifyAttempts: Effect.sync(() => [...groupIdentifyAttempts]),
    getGroupIdentifies: Effect.sync(() => [...groupIdentifies]),
    getIdentifyAttempts: Effect.sync(() => [...identifyAttempts]),
    getIdentifies: Effect.sync(() => [...identifies]),
    resetFailures: Effect.sync(() => {
      shouldFailCaptures = false;
      shouldFailIdentifies = false;
      shouldFailGroupIdentifies = false;
      shouldFailFeatureFlags = false;
    }),
    setFeatureFlags: (flags: Readonly<Record<string, boolean | string>>) =>
      Effect.sync(() => {
        featureFlags = flags;
      }),
  };

  return {
    fixture,
    pushCapturedEvent: (props: EventMessage) => {
      capturedEvents.push(props);
    },
    pushCaptureAttempt: (props: EventMessage) => {
      captureAttempts.push(props);
    },
    pushGroupIdentifyAttempt: (props: GroupIdentifyMessage) => {
      groupIdentifyAttempts.push(props);
    },
    pushGroupIdentify: (props: GroupIdentifyMessage) => {
      groupIdentifies.push(props);
    },
    pushIdentifyAttempt: (props: IdentifyMessage) => {
      identifyAttempts.push(props);
    },
    pushIdentify: (props: IdentifyMessage) => {
      identifies.push(props);
    },
    shouldFailCaptures: () => shouldFailCaptures,
    shouldFailGroupIdentifies: () => shouldFailGroupIdentifies,
    shouldFailIdentifies: () => shouldFailIdentifies,
    getFeatureFlags: () => featureFlags,
    shouldFailFeatureFlags: () => shouldFailFeatureFlags,
  } satisfies PosthogTestStateService;
});

const makeTestFlagEvaluations = (flags: Readonly<Record<string, boolean | string>>) => {
  const base = {
    isEnabled: (key: string) => flags[key] !== undefined && flags[key] !== false,
    getFlag: (key: string) => flags[key],
    getFlagPayload: () => undefined,
    onlyAccessed: () => base,
    only: () => base,
    keys: Object.keys(flags),
  } as unknown as BaseFeatureFlagEvaluations;

  return new FeatureFlagEvaluations(base);
};

const PosthogTestStateLive = Layer.effect(PosthogTestState, makePosthogTest);

const PosthogTestLive = Layer.effect(
  PosthogTest,
  Effect.gen(function* () {
    const posthog = yield* PosthogTestState;
    return posthog.fixture;
  }),
);

const PosthogTestService = Layer.effect(
  PosthogService,
  Effect.gen(function* () {
    const posthog = yield* PosthogTestState;
    return {
      _tag: "@reintersect/backend/posthog/PosthogService" as const,
      capture: Effect.fn("posthog.capture.test")(function* (props: EventMessage) {
        posthog.pushCaptureAttempt(props);

        if (posthog.shouldFailCaptures()) {
          return yield* new PosthogError({
            cause: new PosthogCaptureCause({
              message: "Forced PostHog capture failure",
              originalError: Option.none(),
            }),
          });
        }

        posthog.pushCapturedEvent(props);
      }),
      groupIdentify: Effect.fn("posthog.groupIdentify.test")(function* (
        props: GroupIdentifyMessage,
      ) {
        posthog.pushGroupIdentifyAttempt(props);

        if (posthog.shouldFailGroupIdentifies()) {
          return yield* new PosthogError({
            cause: new PosthogGroupIdentifyCause({
              message: "Forced PostHog group identify failure",
              originalError: Option.none(),
            }),
          });
        }

        posthog.pushGroupIdentify(props);
      }),
      identify: Effect.fn("posthog.identify.test")(function* (props: IdentifyMessage) {
        posthog.pushIdentifyAttempt(props);

        if (posthog.shouldFailIdentifies()) {
          return yield* new PosthogError({
            cause: new PosthogIdentifyCause({
              message: "Forced PostHog identify failure",
              originalError: Option.none(),
            }),
          });
        }

        posthog.pushIdentify(props);
      }),
      flush: Effect.void,
      // Prompt compilation reads from PostHog's own registry, which this fixture does not model.
      // Dying tells a test that reaches it to model what it needs, rather than passing against an
      // invented answer. Feature flags die the same way until a test calls setFeatureFlags.
      evaluateFlags: Effect.fn("posthog.evaluateFlags.test")(function* () {
        if (posthog.shouldFailFeatureFlags()) {
          return yield* new PosthogError({
            cause: new PosthogEvaluateFlagsCause({
              message: "Forced PostHog feature flag failure",
              originalError: Option.none(),
            }),
          });
        }

        const flags = posthog.getFeatureFlags();

        if (!flags) {
          return yield* Effect.die(
            new Error("PostHog feature flags are not modelled by the test fixture."),
          );
        }

        return makeTestFlagEvaluations(flags);
      }),
      prompts: {
        get: Effect.fn("posthog.prompts.get.test")(() =>
          Effect.die(new Error("PostHog prompts are not modelled by the test fixture.")),
        ),
      },
    };
  }),
);

export const PosthogTestLayer = Layer.mergeAll(PosthogTestLive, PosthogTestService).pipe(
  Layer.provide(PosthogTestStateLive),
);
