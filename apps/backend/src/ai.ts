import { createOpenAI } from "@ai-sdk/openai";
import { createAzure } from "@ai-sdk/azure";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { withTracing } from "@posthog/ai";
import { posthog } from "./posthog";
import type { Organization, Team, User } from "@reintersect/database";
import { startSpan } from "@sentry/node";
import { Data, Effect } from "effect";
import { getResourceValue } from "@/utils";
import { generateText as generateTextAi } from "ai";

type SupportedAIProvider = "openai" | "azure" | "openrouter";

const resolveAIProvider = (provider: SupportedAIProvider) => {
  switch (provider) {
    case "openai":
      return createOpenAI({
        fetch: async (url, fetchOptions) =>
          startSpan({ op: "http.client", name: `${fetchOptions?.method} ${url}` }, async (span) => {
            span.setAttribute("http.request.method", fetchOptions?.method);
            span.setAttribute("server.address", url.toString());
            span.setAttribute("server.port", url.toString());
            span.setAttribute("external.service", "openai");

            const response = await fetch(url, fetchOptions);

            span.setAttribute("http.response.status_code", response.status);
            span.setAttribute(
              "http.response_content_length",
              Number(response.headers.get("content-length"))
            );

            return response;
          }),
        apiKey: getResourceValue("AI_KEY"),
      });
    case "azure":
      return createAzure({
        apiKey: getResourceValue("AI_KEY"),
        fetch: async (url, fetchOptions) =>
          startSpan({ op: "http.client", name: `${fetchOptions?.method} ${url}` }, async (span) => {
            span.setAttribute("http.request.method", fetchOptions?.method);
            span.setAttribute("server.address", url.toString());
            span.setAttribute("server.port", url.toString());
            span.setAttribute("external.service", "azure");

            const response = await fetch(url, fetchOptions);

            span.setAttribute("http.response.status_code", response.status);
            span.setAttribute(
              "http.response_content_length",
              Number(response.headers.get("content-length"))
            );

            return response;
          }),
      });
    case "openrouter":
      return createOpenRouter({
        apiKey: getResourceValue("AI_KEY"),
        fetch: async (url, fetchOptions) =>
          startSpan({ op: "http.client", name: `${fetchOptions?.method} ${url}` }, async (span) => {
            span.setAttribute("http.request.method", fetchOptions?.method);
            span.setAttribute("server.address", url.toString());
            span.setAttribute("server.port", url.toString());
            span.setAttribute("external.service", "openrouter");

            const response = await fetch(url, fetchOptions);

            span.setAttribute("http.response.status_code", response.status);
            span.setAttribute(
              "http.response_content_length",
              Number(response.headers.get("content-length"))
            );

            return response;
          }),
      });
  }
};

interface GetModelOptions {
  org?: Organization;
  orgId?: string;
  user?: User;
  userId?: string;
  team?: Team;
  teamId?: string;
  properties?: Record<string, unknown>;
  traceId?: string;
}

const appendObjectIf = <T>(condition: boolean, object: T) => {
  if (condition) {
    return object;
  }
  return {};
};

export const getModel = (
  model: string,
  { org, user, orgId, userId, team, teamId, properties, traceId }: GetModelOptions = {}
) =>
  withTracing(
    resolveAIProvider(getResourceValue("AI_PROVIDER") as SupportedAIProvider)(model),
    posthog,
    {
      ...appendObjectIf(!!traceId, {
        posthogTraceId: traceId,
      }),
      ...appendObjectIf(!!user?.id, {
        posthogDistinctId: user?.id,
      }),
      ...appendObjectIf(!!userId, {
        posthogDistinctId: userId,
      }),
      posthogGroups: {
        ...appendObjectIf(!!org?.id, {
          company: org?.id,
        }),
        ...appendObjectIf(!!team?.id, {
          team: team?.id,
        }),
        ...appendObjectIf(!!orgId, {
          company: orgId,
        }),
        ...appendObjectIf(!!teamId, {
          team: teamId,
        }),
      },
      posthogProperties: {
        ...appendObjectIf(!!properties, properties),
      },
    }
  );

export class GenerateTextError extends Data.TaggedError("GenerateTextError")<{
  readonly originalError: unknown;
}> {}

export const generateText = Effect.fn("generateText")(function* (
  opts: Parameters<typeof generateTextAi>[0]
) {
  return yield* Effect.tryPromise({
    try: () => generateTextAi(opts),
    catch: (error) => new GenerateTextError({ originalError: error }),
  });
});
