import {
  Composio as ComposioClient,
  type ToolRetrievalOptions,
  type ToolRouterCreateSessionConfig,
} from "@composio/core";
import { VercelProvider } from "@composio/vercel";
import { Config, Effect, Redacted } from "effect";
import { ComposioCreateSessionCause, ComposioGetToolsCause } from "#errors/index";
import { ComposioSession } from "#services/composio/session";
import { wrapComposioAsync } from "#services/composio/utils";

export class Composio extends Effect.Service<Composio>()("@reintersect/effect/composio/Composio", {
  effect: Effect.gen(function* () {
    const apiKey = yield* Config.redacted("COMPOSIO_API_KEY");

    const provider = new VercelProvider();
    const composio = new ComposioClient({
      provider,
      apiKey: Redacted.value(apiKey),
    });

    return {
      tools: {
        getRawComposioToolBySlug: (slug: string, options?: ToolRetrievalOptions) =>
          wrapComposioAsync(
            "getRawComposioToolBySlug",
            (signal) => composio.tools.getRawComposioToolBySlug(slug, options, { signal }),
            ComposioGetToolsCause,
            "Failed to get raw composio tool by slug",
          ),
      },
      create: (userId: string, config?: ToolRouterCreateSessionConfig) =>
        wrapComposioAsync(
          "create",
          (signal) => composio.create(userId, config, { signal }),
          ComposioCreateSessionCause,
          "Failed to create composio session",
        ).pipe(Effect.andThen((session) => new ComposioSession(composio, session))),
    };
  }),
}) {}
