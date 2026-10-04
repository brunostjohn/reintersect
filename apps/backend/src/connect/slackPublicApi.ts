import { HttpApiBuilder, HttpServerResponse } from "@effect/platform";
import { Duration, Effect } from "effect";
import { Api } from "#api";
import { consumeConnectBudget } from "./rateLimit";
import { serviceUnavailable } from "./serviceUnavailable";
import { chooseChannel, listInstallChannels } from "./slackChannels";
import { beginSlackInstall, completeSlackInstall } from "./slackOAuth";

const PUBLIC_INSTALL_RATE_LIMIT = 30;

const PUBLIC_INSTALL_RATE_WINDOW = Duration.minutes(10);

const installUnavailable = serviceUnavailable("Slack install is unavailable");

const consumeInstallBudget = (key: string) =>
  consumeConnectBudget({
    key: `connect::slack-install::${key}`,
    limit: PUBLIC_INSTALL_RATE_LIMIT,
    window: PUBLIC_INSTALL_RATE_WINDOW,
  });

const logFailure =
  (operation: string) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    effect.pipe(
      Effect.tapErrorCause((cause) =>
        Effect.logError(`Failed to handle connect.slack.${operation}`, { cause }),
      ),
    );

export const ConnectSlackPublicApiLive = HttpApiBuilder.group(
  Api,
  "ConnectSlackPublic",
  (handlers) =>
    handlers
      .handle("connectSlackOAuthCallback", ({ urlParams }) =>
        completeSlackInstall(urlParams).pipe(
          Effect.map(({ redirectUrl }) =>
            HttpServerResponse.redirect(redirectUrl, { status: 302 }),
          ),
        ),
      )
      .handle("beginConnectSlackInstall", ({ payload: { token } }) =>
        consumeInstallBudget(`begin::${token}`).pipe(
          Effect.andThen(beginSlackInstall({ token })),
          Effect.catchTags({ RedisError: installUnavailable, SlackApiError: installUnavailable }),
          logFailure("beginInstall"),
        ),
      )
      .handle("listConnectSlackChannels", ({ path: { nonce } }) =>
        consumeInstallBudget(`channels::${nonce}`).pipe(
          Effect.andThen(listInstallChannels({ nonce })),
          Effect.catchTags({
            RedisError: installUnavailable,
            SlackApiError: installUnavailable,
            SlackRateLimitedError: installUnavailable,
          }),
          logFailure("listChannels"),
        ),
      )
      .handle("chooseConnectSlackChannel", ({ path: { nonce }, payload: { channelId } }) =>
        consumeInstallBudget(`choose::${nonce}`).pipe(
          Effect.andThen(chooseChannel({ nonce, channelId })),
          Effect.catchTags({
            RedisError: installUnavailable,
            SlackApiError: installUnavailable,
            SlackRateLimitedError: installUnavailable,
          }),
          logFailure("chooseChannel"),
        ),
      ),
);
