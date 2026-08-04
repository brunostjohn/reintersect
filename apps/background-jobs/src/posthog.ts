import { startSpan } from "@sentry/node";
import { PostHog } from "posthog-node";
import { env } from "#env";

// Posthog is disabled in tests because it's not needed
// however, we need to set a token so that the posthog library doesn't throw an assert on init
const posthogToken = process.env.VITEST ? "test_key" : env.POSTHOG_API_TOKEN;

export const posthog = new PostHog(posthogToken, {
  host: "https://eu.i.posthog.com",
  disabled: !!process.env.VITEST,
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
