import type { ToolSet } from "ai";
import type { IntegrationInsertHost, IntegrationToolMode, IntegrationTurnUser } from "./types";
import { Effect, Record } from "effect";
import { loadIntegrationBlockTools } from "./blockTools";
import { integrationsEnabled } from "./flag";

export interface IntegrationAgentToolsOptions {
  readonly user: IntegrationTurnUser;
  readonly mode: IntegrationToolMode;
  readonly insertHost: IntegrationInsertHost;
}

export const loadIntegrationAgentTools = Effect.fn("ai.integrations.agentTools")(function* ({
  user,
  mode,
  insertHost,
}: IntegrationAgentToolsOptions) {
  const enabled = yield* integrationsEnabled(user);

  if (!enabled) return Record.empty<string, ToolSet[string]>();

  return yield* loadIntegrationBlockTools({ user, mode, insertHost }).pipe(
    Effect.catchAllCause((cause) =>
      Effect.logWarning("Continuing the agent turn without integration block tools", {
        cause,
      }).pipe(Effect.as(Record.empty<string, ToolSet[string]>())),
    ),
  );
});
