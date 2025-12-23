import { EventMessage, PostHog } from "posthog-node";
import { startSpan } from "@sentry/node";
import { Resource as SSTResource } from "sst";
import { Data, Effect, Redacted } from "effect";
import { Resource } from "./resource";

export const posthog = new PostHog(SSTResource.POSTHOG_API_TOKEN.value, {
  host: "https://eu.i.posthog.com",
  fetch: async (url, fetchOptions) =>
    startSpan({ op: "http.client", name: `${fetchOptions.method} ${url}` }, async (span) => {
      const parsedURL = new URL(url);
      span.setAttribute("external.service", "posthog");
      span.setAttribute("http.request.method", fetchOptions.method);
      span.setAttribute("server.address", parsedURL.hostname);
      span.setAttribute("server.port", parsedURL.port || undefined);

      const response = await fetch(url, fetchOptions);

      span.setAttribute("http.response.status_code", response.status);
      span.setAttribute(
        "http.response_content_length",
        Number(response.headers.get("content-length"))
      );

      return response;
    }),
});

export class PosthogError extends Data.TaggedError("PosthogError")<{
  readonly originalError: Error;
}> {}

export class PosthogService extends Effect.Service<PosthogService>()(
  "@reintersect/backend/posthog/PosthogService",
  {
    effect: Effect.gen(function* () {
      const resource = yield* Resource;
      const posthogToken = yield* resource.get("POSTHOG_API_TOKEN");

      const posthog = new PostHog(Redacted.value(posthogToken).value, {
        host: "https://eu.i.posthog.com",
        fetch: async (url, fetchOptions) =>
          startSpan({ op: "http.client", name: `${fetchOptions.method} ${url}` }, async (span) => {
            const parsedURL = new URL(url);
            span.setAttribute("external.service", "posthog");
            span.setAttribute("http.request.method", fetchOptions.method);
            span.setAttribute("server.address", parsedURL.hostname);
            span.setAttribute("server.port", parsedURL.port || undefined);

            const response = await fetch(url, fetchOptions);

            span.setAttribute("http.response.status_code", response.status);
            span.setAttribute(
              "http.response_content_length",
              Number(response.headers.get("content-length"))
            );

            return response;
          }),
      });

      return {
        capture: Effect.fn("posthog.capture")(function* (props: EventMessage) {
          return yield* Effect.try(() => posthog.capture(props)).pipe(
            Effect.mapError((e) => new PosthogError({ originalError: e }))
          );
        }),
      };
    }),
    dependencies: [Resource.Default],
  }
) {}
