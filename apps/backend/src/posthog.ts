import { PostHog } from "posthog-node";
import { env } from "./env";
import { startSpan } from "@sentry/node";

export const posthog = new PostHog(env.POSTHOG_API_TOKEN, {
  host: "https://eu.i.posthog.com",
  fetch: async (url, fetchOptions) =>
    startSpan({ op: "http.client", name: `${fetchOptions.method} ${url}` }, async (span) => {
      const parsedURL = new URL(url, location.origin);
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
