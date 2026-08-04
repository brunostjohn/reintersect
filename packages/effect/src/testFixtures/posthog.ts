import type { EventMessage } from "posthog-node";
import { Context, Effect, Layer, Option } from "effect";
import {
  PosthogCaptureCause,
  PosthogError,
  PosthogGroupIdentifyCause,
  PosthogIdentifyCause,
} from "#errors/index";
import { type GroupIdentifyMessage, type IdentifyMessage, PosthogService } from "#services/index";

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
    failGroupIdentifies: Effect.Effect<void>;
    resetFailures: Effect.Effect<void>;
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

  const fixture = {
    failCaptures: Effect.sync(() => {
      shouldFailCaptures = true;
    }),
    failGroupIdentifies: Effect.sync(() => {
      shouldFailGroupIdentifies = true;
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
      capture: Effect.fn("posthog.capture.test")(function* (props: EventMessage) {
        posthog.pushCaptureAttempt(props);

        if (posthog.shouldFailCaptures()) {
          return yield* Effect.fail(
            new PosthogError({
              cause: new PosthogCaptureCause({
                message: "Forced PostHog capture failure",
                originalError: Option.none(),
              }),
            }),
          );
        }

        posthog.pushCapturedEvent(props);
      }),
      groupIdentify: Effect.fn("posthog.groupIdentify.test")(function* (
        props: GroupIdentifyMessage,
      ) {
        posthog.pushGroupIdentifyAttempt(props);

        if (posthog.shouldFailGroupIdentifies()) {
          return yield* Effect.fail(
            new PosthogError({
              cause: new PosthogGroupIdentifyCause({
                message: "Forced PostHog group identify failure",
                originalError: Option.none(),
              }),
            }),
          );
        }

        posthog.pushGroupIdentify(props);
      }),
      identify: Effect.fn("posthog.identify.test")(function* (props: IdentifyMessage) {
        posthog.pushIdentifyAttempt(props);

        if (posthog.shouldFailIdentifies()) {
          return yield* Effect.fail(
            new PosthogError({
              cause: new PosthogIdentifyCause({
                message: "Forced PostHog identify failure",
                originalError: Option.none(),
              }),
            }),
          );
        }

        posthog.pushIdentify(props);
      }),
      flush: Effect.void,
      // Feature-flag evaluation and prompt compilation both read from PostHog's own registries,
      // which this fixture does not model. Dying tells a test that reaches them to model what it
      // needs, rather than passing against an invented answer.
      evaluateFlags: Effect.fn("posthog.evaluateFlags.test")(() =>
        Effect.die(new Error("PostHog feature flags are not modelled by the test fixture.")),
      ),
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
