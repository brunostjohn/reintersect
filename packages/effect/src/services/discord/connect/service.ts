import type { DiscordConnectClient } from "./types";
import { REST } from "@discordjs/rest";
import { APIVersion } from "discord-api-types/v10";
import { Config, Effect, type Option } from "effect";
import { type DiscordCredential, DiscordNotConfiguredError } from "#errors/discord";
import { rejectLongRateLimit } from "#services/discord/request";
import { DiscordTransport } from "#services/discord/transport";
import { makeChannels } from "./channels";
import { makeGuilds } from "./guilds";
import { makeInstall } from "./install";
import { makeInteractions } from "./interactions";
import { makeReactions } from "./reactions";
import { makeWebhooks } from "./webhooks";

const DEFAULT_DISCORD_API_BASE_URL = "https://discord.com/api";

const DEFAULT_DISCORD_CDN_BASE_URL = "https://cdn.discordapp.com";

const trimTrailingSlashes = (url: string) => url.replace(/\/+$/, "");

const required = <A>(value: Option.Option<A>, credential: DiscordCredential) =>
  Effect.mapError(value, () => new DiscordNotConfiguredError({ credential }));

export class DiscordConnect extends Effect.Service<DiscordConnect>()(
  "@reintersect/effect/services/DiscordConnect",
  {
    dependencies: [DiscordTransport.Default],
    scoped: Effect.gen(function* () {
      const transport = yield* DiscordTransport;
      const clientId = yield* Config.option(Config.string("DISCORD_CONNECT_CLIENT_ID"));
      const clientSecret = yield* Config.option(Config.redacted("DISCORD_CONNECT_CLIENT_SECRET"));
      const botToken = yield* Config.option(Config.redacted("DISCORD_CONNECT_BOT_TOKEN"));
      const publicKey = yield* Config.option(Config.string("DISCORD_CONNECT_PUBLIC_KEY"));

      const gatewayUrl = yield* Config.option(
        Config.string("DISCORD_GATEWAY_URL").pipe(Config.map(trimTrailingSlashes)),
      );
      const apiBaseUrl = yield* Config.string("DISCORD_API_BASE_URL").pipe(
        Config.withDefault(DEFAULT_DISCORD_API_BASE_URL),
        Config.map(trimTrailingSlashes),
      );
      const cdnBaseUrl = yield* Config.string("DISCORD_CDN_BASE_URL").pipe(
        Config.withDefault(DEFAULT_DISCORD_CDN_BASE_URL),
        Config.map(trimTrailingSlashes),
      );

      const rest = yield* Effect.acquireRelease(
        Effect.sync(
          () =>
            new REST({
              api: apiBaseUrl,
              cdn: cdnBaseUrl,
              version: APIVersion,
              retries: 0,
              rejectOnRateLimit: rejectLongRateLimit,
              makeRequest: transport.makeRequest,
            }),
        ),
        (created) =>
          Effect.sync(() => {
            created.clearHashSweeper();
            created.clearHandlerSweeper();
          }),
      );
      const client = {
        rest,
        apiBaseUrl,
        gatewayUrl,
        clientId: required(clientId, "connectClientId"),
        clientSecret: required(clientSecret, "connectClientSecret"),
        botToken: required(botToken, "connectBotToken"),
      } satisfies DiscordConnectClient;

      return {
        cdnBaseUrl,
        gatewayUrl,
        clientId: client.clientId,
        botToken: client.botToken,
        publicKey: required(publicKey, "connectPublicKey"),
        ...makeInstall(client),
        ...makeGuilds(client),
        ...makeChannels(client),
        ...makeWebhooks(client),
        ...makeReactions(client),
        ...makeInteractions(client),
      };
    }),
  },
) {}
