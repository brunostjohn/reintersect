import { HttpApiBuilder } from "@effect/platform";
import { DiscordInteractionVerifier } from "@reintersect/effect/services";
import { ConfigError, Effect } from "effect";
import { Api } from "#api";
import { serviceUnavailable } from "#connect/serviceUnavailable";
import { acceptDiscordInteraction, answerDiscordInteraction } from "./interactions";

export const ConnectDiscordInteractionsApiLive = HttpApiBuilder.group(
  Api,
  "ConnectDiscordInteractions",
  (handlers) =>
    handlers.handle("connectDiscordInteractions", ({ request }) =>
      acceptDiscordInteraction(request).pipe(
        Effect.tap(({ accepted }) =>
          Effect.forkDaemon(
            Effect.transposeMapOption(accepted, answerDiscordInteraction).pipe(
              Effect.tapErrorCause((cause) =>
                Effect.logError("Failed to answer a Discord interaction", cause),
              ),
            ),
          ),
        ),
        Effect.map(({ ack }) => ack),
        Effect.catchTag(
          "TimeoutException",
          serviceUnavailable("Timed out accepting a Discord interaction"),
        ),
        Effect.provide(DiscordInteractionVerifier.Default),
        Effect.catchIf(
          ConfigError.isConfigError,
          serviceUnavailable("Discord interactions are not configured"),
        ),
      ),
    ),
);
