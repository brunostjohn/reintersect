import { HttpApiBuilder, HttpServerResponse } from "@effect/platform";
import { SlackEventVerifier } from "@reintersect/effect/services";
import { ConfigError, Effect } from "effect";
import { Api } from "#api";
import { serviceUnavailable } from "./serviceUnavailable";
import { handleSlackCommand } from "./slackCommands";
import { handleSlackEvent } from "./slackEvents";
import { acceptSlackInteraction, answerSlackInteraction } from "./slackInteractions";

export const ConnectSlackEventsApiLive = HttpApiBuilder.group(
  Api,
  "ConnectSlackEvents",
  (handlers) =>
    handlers
      .handle("connectSlackEvents", ({ request }) =>
        handleSlackEvent(request).pipe(
          Effect.catchIf(
            (error) =>
              error._tag === "WebhookPayloadError" && error.reason === "PayloadDidNotMatchSchema",
            () => Effect.succeed({ status: "ignored" as const }),
          ),
          Effect.catchTags({
            DbError: serviceUnavailable("Could not store a Slack event"),
            TimeoutException: serviceUnavailable("Timed out storing a Slack event"),
          }),
          Effect.provide(SlackEventVerifier.Default),
          Effect.catchIf(
            ConfigError.isConfigError,
            serviceUnavailable("Slack events are not configured"),
          ),
        ),
      )
      .handle("connectSlackCommands", ({ request }) =>
        handleSlackCommand(request).pipe(
          Effect.catchTags({
            DbError: serviceUnavailable("Could not answer a Slack command"),
            TimeoutException: serviceUnavailable("Timed out answering a Slack command"),
          }),
          Effect.provide(SlackEventVerifier.Default),
          Effect.catchIf(
            ConfigError.isConfigError,
            serviceUnavailable("Slack commands are not configured"),
          ),
        ),
      )
      .handle("connectSlackInteractions", ({ request }) =>
        acceptSlackInteraction(request).pipe(
          Effect.tap((accepted) =>
            Effect.forkDaemon(
              Effect.transposeMapOption(accepted, answerSlackInteraction).pipe(
                Effect.tapErrorCause((cause) =>
                  Effect.logError("Failed to answer a Slack interaction", cause),
                ),
              ),
            ),
          ),
          Effect.as(HttpServerResponse.empty({ status: 200 })),
          Effect.catchTag(
            "TimeoutException",
            serviceUnavailable("Timed out accepting a Slack interaction"),
          ),
          Effect.provide(SlackEventVerifier.Default),
          Effect.catchIf(
            ConfigError.isConfigError,
            serviceUnavailable("Slack interactions are not configured"),
          ),
        ),
      ),
);
