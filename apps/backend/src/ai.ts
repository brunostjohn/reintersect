import { createOpenAI } from "@ai-sdk/openai";
import { createAzure } from "@ai-sdk/azure";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { withTracing } from "@posthog/ai";
import { env } from "./env";
import { posthog } from "./posthog";
import type { Organization, Team, User } from "@reintersect/database";

type SupportedAIProvider = "openai" | "azure" | "openrouter";

const resolveAIProvider = (provider: SupportedAIProvider) => {
  switch (provider) {
    case "openai":
      return createOpenAI({
        apiKey: env.AI_KEY,
      });
    case "azure":
      return createAzure({
        apiKey: env.AI_KEY,
      });
    case "openrouter":
      return createOpenRouter({
        apiKey: env.AI_KEY,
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
  withTracing(resolveAIProvider(env.AI_PROVIDER)(model), posthog, {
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
  });
