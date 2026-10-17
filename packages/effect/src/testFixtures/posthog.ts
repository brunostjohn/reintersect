import type { EventMessage } from "posthog-node";
import { Context, Effect, Layer, Option } from "effect";
import {
  PosthogCaptureCause,
  PosthogError,
  PosthogGroupIdentifyCause,
  PosthogIdentifyCause,
} from "#errors/index";
import {
  type GroupIdentifyMessage,
  type IdentifyMessage,
  PosthogService,
} from "#services/posthog/index";

export class PosthogTest extends Context.Tag("@reintersect/effect/testFixtures/posthog")<
  PosthogTest,
  {
    getCaptureAttempts: Effect.Effect<EventMessage[]>;
    getCapturedEvents: Effect.Effect<EventMessage[]>;
    getAiCaptureAttempts: Effect.Effect<EventMessage[]>;
    getCapturedAiEvents: Effect.Effect<EventMessage[]>;
    getGroupIdentifyAttempts: Effect.Effect<GroupIdentifyMessage[]>;
    getIdentifies: Effect.Effect<IdentifyMessage[]>;
    getGroupIdentifies: Effect.Effect<GroupIdentifyMessage[]>;
    getIdentifyAttempts: Effect.Effect<IdentifyMessage[]>;
    failCaptures: Effect.Effect<void>;
    failIdentifies: Effect.Effect<void>;
    failGroupIdentifies: Effect.Effect<void>;
    resetFailures: Effect.Effect<void>;
  }
>() {}

interface PosthogTestStateService {
  fixture: Context.Tag.Service<PosthogTest>;
  pushCapturedEvent: (props: EventMessage) => void;
  pushCaptureAttempt: (props: EventMessage) => void;
  pushCapturedAiEvent: (props: EventMessage) => void;
  pushAiCaptureAttempt: (props: EventMessage) => void;
  pushGroupIdentifyAttempt: (props: GroupIdentifyMessage) => void;
  pushGroupIdentify: (props: GroupIdentifyMessage) => void;
  pushIdentifyAttempt: (props: IdentifyMessage) => void;
  pushIdentify: (props: IdentifyMessage) => void;
  shouldFailCaptures: () => boolean;
  shouldFailIdentifies: () => boolean;
  shouldFailGroupIdentifies: () => boolean;
}

class PosthogTestState extends Context.Tag("@reintersect/effect/testFixtures/PosthogTestState")<
  PosthogTestState,
  PosthogTestStateService
>() {}

const makePosthogTest = Effect.sync(() => {
  const capturedEvents = [] as EventMessage[];
  const captureAttempts = [] as EventMessage[];
  const capturedAiEvents = [] as EventMessage[];
  const aiCaptureAttempts = [] as EventMessage[];
  const identifies = [] as IdentifyMessage[];
  const identifyAttempts = [] as IdentifyMessage[];
  const groupIdentifies = [] as GroupIdentifyMessage[];
  const groupIdentifyAttempts = [] as GroupIdentifyMessage[];
  const failures = { captures: false, groupIdentifies: false, identifies: false };

  const fixture = {
    failCaptures: Effect.sync(() => {
      failures.captures = true;
    }),
    failGroupIdentifies: Effect.sync(() => {
      failures.groupIdentifies = true;
    }),
    failIdentifies: Effect.sync(() => {
      failures.identifies = true;
    }),
    getCaptureAttempts: Effect.sync(() => [...captureAttempts]),
    getCapturedEvents: Effect.sync(() => [...capturedEvents]),
    getAiCaptureAttempts: Effect.sync(() => [...aiCaptureAttempts]),
    getCapturedAiEvents: Effect.sync(() => [...capturedAiEvents]),
    getGroupIdentifyAttempts: Effect.sync(() => [...groupIdentifyAttempts]),
    getGroupIdentifies: Effect.sync(() => [...groupIdentifies]),
    getIdentifyAttempts: Effect.sync(() => [...identifyAttempts]),
    getIdentifies: Effect.sync(() => [...identifies]),
    resetFailures: Effect.sync(() => {
      failures.captures = false;
      failures.identifies = false;
      failures.groupIdentifies = false;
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
    pushCapturedAiEvent: (props: EventMessage) => {
      capturedAiEvents.push(props);
    },
    pushAiCaptureAttempt: (props: EventMessage) => {
      aiCaptureAttempts.push(props);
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
    shouldFailCaptures: () => failures.captures,
    shouldFailGroupIdentifies: () => failures.groupIdentifies,
    shouldFailIdentifies: () => failures.identifies,
  } satisfies PosthogTestStateService;
});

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
      isFeatureEnabled: Effect.fn("posthog.isFeatureEnabled.test")(() => Effect.succeed(true)),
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
      captureAi: Effect.fn("posthog.captureAi.test")(function* (props: EventMessage) {
        posthog.pushAiCaptureAttempt(props);

        if (posthog.shouldFailCaptures()) {
          return yield* new PosthogError({
            cause: new PosthogCaptureCause({
              message: "Forced PostHog AI capture failure",
              originalError: Option.none(),
            }),
          });
        }

        posthog.pushCapturedAiEvent(props);

        return props.uuid ?? "ai-event";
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
      // invented answer.
      prompts: {
        get: Effect.fn("posthog.prompts.get.test")(() =>
          Effect.die(new Error("PostHog prompts are not modelled by the test fixture.")),
        ),
        getWithOptions: Effect.fn("posthog.prompts.getWithOptions.test")(() =>
          Effect.die(new Error("PostHog prompts are not modelled by the test fixture.")),
        ),
      },
    };
  }),
);

export const PosthogTestLayer = Layer.mergeAll(PosthogTestLive, PosthogTestService).pipe(
  Layer.provide(PosthogTestStateLive),
);
