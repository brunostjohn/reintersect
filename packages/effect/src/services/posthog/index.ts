import type { GroupIdentifyMessage, IdentifyMessage } from "./types";
import { startSpan } from "@sentry/node";
import { Config, Effect, Option, Redacted } from "effect";
import { type EventMessage, PostHog } from "posthog-node";
import {
  PosthogCaptureCause,
  PosthogError,
  PosthogGroupIdentifyCause,
  PosthogIdentifyCause,
} from "#errors/index";

export * from "./types";

export class PosthogService extends Effect.Service<PosthogService>()(
  "@reintersect/backend/posthog/PosthogService",
  {
    effect: Effect.gen(function* () {
      const posthogToken = yield* Config.redacted("POSTHOG_API_TOKEN");

      const posthog = new PostHog(Redacted.value(posthogToken), {
        host: "https://eu.i.posthog.com",
        fetch: async (url, fetchOptions) =>
          startSpan({ op: "http.client", name: `${fetchOptions.method} posthog` }, async (span) => {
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
          }),
      });

      return {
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
      };
    }),
  },
) {}
