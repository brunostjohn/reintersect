import { Composio as ComposioClient, type ToolRouterCreateSessionConfig } from "@composio/core";
import { VercelProvider } from "@composio/vercel";
import { Config, Effect, Redacted } from "effect";
import { ComposioCreateSessionCause } from "#errors/index";
import { ComposioAuthConfigs } from "#services/composio/authConfigs";
import { ComposioConnectedAccounts } from "#services/composio/connectedAccounts";
import { ComposioSession } from "#services/composio/session";
import { ComposioToolkits } from "#services/composio/toolkits";
import { ComposioTools } from "#services/composio/tools";
import { ComposioTriggers } from "#services/composio/triggers";
import { wrapComposioAsync } from "#services/composio/utils";

export class Composio extends Effect.Service<Composio>()("@reintersect/effect/composio/Composio", {
  effect: Effect.gen(function* () {
    const apiKey = yield* Config.redacted("COMPOSIO_API_KEY");
    const webhookSecret = yield* Config.redacted("COMPOSIO_WEBHOOK_SECRET");

    const provider = new VercelProvider();
    const composio = new ComposioClient({
      provider,
      apiKey: Redacted.value(apiKey),
    });

    return {
      tools: new ComposioTools(composio),
      toolkits: new ComposioToolkits(composio),
      authConfigs: new ComposioAuthConfigs(composio),
      connectedAccounts: new ComposioConnectedAccounts(composio),
      triggers: new ComposioTriggers(composio, webhookSecret),
      create: (userId: string, config?: ToolRouterCreateSessionConfig) =>
        wrapComposioAsync({
          operation: "create",
          message: "Failed to create composio session",
          cause: ComposioCreateSessionCause,
          run: (signal) => composio.create(userId, config, { signal }),
        }).pipe(Effect.andThen((session) => new ComposioSession(session))),
    };
  }),
}) {}
