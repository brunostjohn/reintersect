import { HttpApiBuilder, HttpServerResponse } from "@effect/platform";
import { Duration, Effect } from "effect";
import { Api } from "#api";
import { consumeConnectBudget } from "#connect/rateLimit";
import { serviceUnavailable } from "#connect/serviceUnavailable";
import { listDiscordInstallChannels } from "./channels";
import { chooseDiscordChannel } from "./install";
import { beginDiscordInstall, completeDiscordInstall } from "./oauth";

const PUBLIC_INSTALL_RATE_LIMIT = 30;

const PUBLIC_INSTALL_RATE_WINDOW = Duration.minutes(10);

const installUnavailable = serviceUnavailable("Discord install is unavailable");

const consumeInstallBudget = (key: string) =>
  consumeConnectBudget({
    key: `connect::discord-install::${key}`,
    limit: PUBLIC_INSTALL_RATE_LIMIT,
    window: PUBLIC_INSTALL_RATE_WINDOW,
  });

const logFailure =
  (operation: string) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    effect.pipe(
      Effect.tapErrorCause((cause) =>
        Effect.logError(`Failed to handle connect.discord.${operation}`, { cause }),
      ),
    );

export const ConnectDiscordPublicApiLive = HttpApiBuilder.group(
  Api,
  "ConnectDiscordPublic",
  (handlers) =>
    handlers
      .handle("connectDiscordOAuthCallback", ({ urlParams }) =>
        completeDiscordInstall(urlParams).pipe(
          Effect.map(({ redirectUrl }) =>
            HttpServerResponse.redirect(redirectUrl, { status: 302 }),
          ),
        ),
      )
      .handle("beginConnectDiscordInstall", ({ payload: { inviteToken } }) =>
        consumeInstallBudget(`begin::${inviteToken}`).pipe(
          Effect.andThen(beginDiscordInstall({ inviteToken })),
          Effect.catchTags({
            RedisError: installUnavailable,
            DiscordNotConfiguredError: installUnavailable,
          }),
          logFailure("beginInstall"),
        ),
      )
      .handle("listConnectDiscordChannels", ({ path: { nonce } }) =>
        consumeInstallBudget(`channels::${nonce}`).pipe(
          Effect.andThen(listDiscordInstallChannels({ nonce })),
          Effect.catchTags({
            RedisError: installUnavailable,
            DiscordRequestError: installUnavailable,
            DiscordNotConfiguredError: installUnavailable,
          }),
          logFailure("listChannels"),
        ),
      )
      .handle("chooseConnectDiscordChannel", ({ path: { nonce }, payload }) =>
        consumeInstallBudget(`choose::${nonce}`).pipe(
          Effect.andThen(
            chooseDiscordChannel({
              nonce,
              channelId: payload.channelId,
              defaultTagId: payload.defaultTagId,
            }),
          ),
          Effect.catchTags({
            RedisError: installUnavailable,
            DiscordRequestError: installUnavailable,
            DiscordNotConfiguredError: installUnavailable,
            AgentEnvironmentEncryptionError: installUnavailable,
          }),
          logFailure("chooseChannel"),
        ),
      ),
);
