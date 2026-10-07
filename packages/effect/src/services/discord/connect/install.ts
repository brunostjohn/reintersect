import type {
  DiscordConnectClient,
  DiscordConnectExchangeCodeOptions,
  DiscordConnectIdentifyUrlOptions,
  DiscordConnectInstall,
  DiscordConnectInstallUrlOptions,
  DiscordQuery,
} from "./types";
import { makeURLSearchParams } from "@discordjs/rest";
import { Effect } from "effect";
import { DiscordRequestError } from "#errors/discord";
import { exchangeCode } from "./oauth";

const INSTALL_SCOPE = "bot applications.commands identify";

const IDENTIFY_SCOPE = "identify";

export const makeInstall = ({ rest, apiBaseUrl, clientId, clientSecret }: DiscordConnectClient) => {
  const authorizeUrl = (query: DiscordQuery) =>
    `${new URL("/oauth2/authorize", apiBaseUrl)}?${makeURLSearchParams(query)}`;

  return {
    installUrl: Effect.fn("discord.connect.installUrl")(function* ({
      state,
      redirectUri,
      permissions,
      guildId,
    }: DiscordConnectInstallUrlOptions) {
      const id = yield* clientId;

      return authorizeUrl({
        client_id: id,
        scope: INSTALL_SCOPE,
        permissions: permissions.toString(),
        response_type: "code",
        redirect_uri: redirectUri,
        state,
        integration_type: "0",
        guild_id: guildId,
      });
    }),
    exchangeInstallCode: Effect.fn("discord.connect.exchangeInstallCode")(function* ({
      code,
      redirectUri,
    }: DiscordConnectExchangeCodeOptions) {
      const id = yield* clientId;
      const secret = yield* clientSecret;

      const { guild, user } = yield* exchangeCode({
        rest,
        clientId: id,
        clientSecret: secret,
        operation: "exchangeInstallCode",
        code,
        redirectUri,
      });
      const installed = yield* Effect.mapError(
        guild,
        () =>
          new DiscordRequestError({
            operation: "exchangeInstallCode",
            reason: "invalidRequest",
            status: null,
            code: null,
          }),
      );
      yield* Effect.annotateCurrentSpan("discord.guild_id", installed.id);

      return { guild: installed, installer: user } satisfies DiscordConnectInstall;
    }),
    identifyUrl: Effect.fn("discord.connect.identifyUrl")(function* ({
      state,
      redirectUri,
    }: DiscordConnectIdentifyUrlOptions) {
      const id = yield* clientId;

      return authorizeUrl({
        client_id: id,
        scope: IDENTIFY_SCOPE,
        response_type: "code",
        redirect_uri: redirectUri,
        state,
      });
    }),
    exchangeIdentifyCode: Effect.fn("discord.connect.exchangeIdentifyCode")(function* ({
      code,
      redirectUri,
    }: DiscordConnectExchangeCodeOptions) {
      const id = yield* clientId;
      const secret = yield* clientSecret;

      const { user } = yield* exchangeCode({
        rest,
        clientId: id,
        clientSecret: secret,
        operation: "exchangeIdentifyCode",
        code,
        redirectUri,
      });

      return user;
    }),
  };
};
