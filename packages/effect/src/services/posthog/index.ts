import type { PromptsAndArgs } from "#types/index";
import type {
  EvaluateFeatureFlagOptions,
  FeatureFlagNames,
  GetPromptOptions,
  GroupIdentifyMessage,
  IdentifyMessage,
  PosthogPrompts,
  PromptArgs,
} from "./types";
import { Prompts } from "@posthog/ai";
import { startSpan } from "@sentry/node";
import { Config, Effect, Option, Redacted } from "effect";
import { type EventMessage, PostHog } from "posthog-node";
import {
  PosthogCaptureCause,
  PosthogCompilePromptsCause,
  PosthogError,
  PosthogFeatureFlagCause,
  PosthogFlushCause,
  PosthogGetPromptsCause,
  PosthogGroupIdentifyCause,
  PosthogIdentifyCause,
} from "#errors/index";

export * from "./types";

const FEATURE_FLAG_POLLING_INTERVAL_MS = 30_000;

export class PosthogService extends Effect.Service<PosthogService>()(
  "@reintersect/backend/posthog/PosthogService",
  {
    effect: Effect.gen(function* () {
      const posthogToken = yield* Config.redacted("POSTHOG_API_TOKEN");
      const posthogPersonal = yield* Config.redacted("POSTHOG_PERSONAL_API_KEY");

      const posthog = yield* Effect.acquireRelease(
        Effect.sync(
          () =>
            new PostHog(Redacted.value(posthogToken), {
              host: "https://eu.i.posthog.com",
              personalApiKey: Redacted.value(posthogPersonal),
              featureFlagsPollingInterval: FEATURE_FLAG_POLLING_INTERVAL_MS,
              fetch: async (url, fetchOptions) =>
                startSpan(
                  { op: "http.client", name: `${fetchOptions.method} posthog` },
                  async (span) => {
                    const parsedURL = new URL(url);
                    span.setAttribute("external.service", "posthog");
                    span.setAttribute("http.request.method", fetchOptions.method);
                    span.setAttribute("server.address", parsedURL.hostname);
                    span.setAttribute("server.port", parsedURL.port || undefined);

                    const response = await fetch(url, fetchOptions);

                    span.setAttribute("http.response.status_code", response.status);
                    span.setAttribute(
                      "http.response_content_length",
                      Number(response.headers.get("content-length")),
                    );

                    return response;
                  },
                ),
            }),
        ),
        (acquiredPosthog: PostHog) => Effect.promise(() => acquiredPosthog.flush()),
      );

      const prompts = new Prompts({
        personalApiKey: Redacted.value(posthogPersonal),
        projectApiKey: Redacted.value(posthogToken),
        host: "https://eu.i.posthog.com",
      });

      const promptsPrivate = {
        get: (name: PosthogPrompts, options?: GetPromptOptions) =>
          Effect.tryPromise({
            try: () => prompts.get(name, { ...options, withMetadata: true }),
            catch: (error) =>
              new PosthogError({
                cause: new PosthogGetPromptsCause({
                  originalError: Option.fromNullable(error),
                  message: "Failed to get prompt",
                }),
              }),
          }).pipe(Effect.withSpan("posthog.prompts.get")),
        compile: <T extends keyof PromptsAndArgs>(prompt: string, ...args: PromptArgs<T>) =>
          Effect.try({
            try: () => prompts.compile(prompt, args[0] ?? {}),
            catch: (error) =>
              new PosthogError({
                cause: new PosthogCompilePromptsCause({
                  originalError: Option.fromNullable(error),
                  message: "Failed to compile prompt",
                }),
              }),
          }).pipe(Effect.withSpan("posthog.prompts.compile")),
        clearCache: Effect.sync(() => prompts.clearCache()).pipe(
          Effect.withSpan("posthog.prompts.clearCache"),
        ),
      };

      return {
        isFeatureEnabled: Effect.fn("posthog.isFeatureEnabled")(function* (
          name: FeatureFlagNames,
          options: EvaluateFeatureFlagOptions,
        ) {
          const flags = yield* Effect.tryPromise({
            try: () =>
              posthog.evaluateFlags(options.distinctId, {
                flagKeys: [name],
                groups: options.groups,
                groupProperties: options.groupProperties,
                personProperties: options.personProperties,
              }),
            catch: (error) =>
              new PosthogError({
                cause: new PosthogFeatureFlagCause({
                  originalError: Option.fromNullable(error),
                  message: "Failed to evaluate feature flag",
                }),
              }),
          });

          return flags.isEnabled(name);
        }),
        flush: Effect.tryPromise({
          try: () => posthog.flush(),
          catch: (error) =>
            new PosthogError({
              cause: new PosthogFlushCause({
                originalError: Option.fromNullable(error),
                message: "Failed to flush",
              }),
            }),
        }).pipe(Effect.withSpan("posthog.flush")),
        capture: Effect.fn("posthog.capture")(function* (props: EventMessage) {
          return yield* Effect.try(() => posthog.capture(props)).pipe(
            Effect.mapError(
              (e) =>
                new PosthogError({
                  cause: new PosthogCaptureCause({
                    originalError: Option.fromNullable(e),
                    message: "Failed to capture event",
                  }),
                }),
            ),
          );
        }),
        captureAi: Effect.fn("posthog.captureAi")(function* (props: EventMessage) {
          return yield* Effect.try(() => posthog.captureAi(props)).pipe(
            Effect.mapError(
              (e) =>
                new PosthogError({
                  cause: new PosthogCaptureCause({
                    originalError: Option.fromNullable(e),
                    message: "Failed to capture AI event",
                  }),
                }),
            ),
          );
        }),
        groupIdentify: Effect.fn("posthog.groupIdentify")(function* (props: GroupIdentifyMessage) {
          return yield* Effect.try(() => posthog.groupIdentify(props)).pipe(
            Effect.mapError(
              (e) =>
                new PosthogError({
                  cause: new PosthogGroupIdentifyCause({
                    originalError: Option.fromNullable(e),
                    message: "Failed to identify group",
                  }),
                }),
            ),
          );
        }),
        identify: Effect.fn("posthog.identify")(function* (props: IdentifyMessage) {
          return yield* Effect.try(() => posthog.identify(props)).pipe(
            Effect.mapError(
              (e) =>
                new PosthogError({
                  cause: new PosthogIdentifyCause({
                    originalError: Option.fromNullable(e),
                    message: "Failed to identify user",
                  }),
                }),
            ),
          );
        }),
        prompts: {
          get: Effect.fn("posthog.prompts.getAndCompile")(function* <
            T extends keyof PromptsAndArgs,
          >(name: T, ...args: PromptArgs<T>) {
            const prompt = yield* promptsPrivate.get(name);
            const compiledPrompt = yield* promptsPrivate.compile<T>(prompt.prompt, ...args);

            return {
              prompt,
              compiledPrompt,
            };
          }),
          getWithOptions: Effect.fn("posthog.prompts.getAndCompileWithOptions")(function* <
            T extends keyof PromptsAndArgs,
          >(name: T, options: GetPromptOptions, ...args: PromptArgs<T>) {
            const prompt = yield* promptsPrivate.get(name, options);
            const compiledPrompt = yield* promptsPrivate.compile<T>(prompt.prompt, ...args);

            return {
              prompt,
              compiledPrompt,
            };
          }),
        },
      };
    }),
  },
) {}
