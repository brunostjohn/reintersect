import type { DiscordGatewayConnect } from "./types";
import { REST } from "@discordjs/rest";
import { APIVersion } from "discord-api-types/v10";
import { Config, Effect, Redacted } from "effect";
import { rejectLongRateLimit } from "#services/discord/request";
import { DiscordTransport } from "#services/discord/transport";
import { connectDiscordGateway, DISCORD_GATEWAY_QUEUE_CAPACITY } from "./connect";

const DEFAULT_DISCORD_API_BASE_URL = "https://discord.com/api";

const trimTrailingSlashes = (url: string) => url.replace(/\/+$/, "");

export class DiscordGatewayConnector extends Effect.Service<DiscordGatewayConnector>()(
  "@reintersect/effect/services/DiscordGatewayConnector",
  {
    dependencies: [DiscordTransport.Default],
    effect: Effect.gen(function* () {
      const transport = yield* DiscordTransport;

      const apiBaseUrl = yield* Config.string("DISCORD_API_BASE_URL").pipe(
        Config.withDefault(DEFAULT_DISCORD_API_BASE_URL),
        Config.map(trimTrailingSlashes),
      );
      const gatewayUrl = yield* Config.option(
        Config.string("DISCORD_GATEWAY_URL").pipe(Config.map(trimTrailingSlashes)),
      );

      const connect: DiscordGatewayConnect = Effect.fn("discord.gateway.connector.connect")(
        function* (options) {
          const rest = yield* Effect.acquireRelease(
            Effect.sync(() =>
              new REST({
                api: apiBaseUrl,
                version: APIVersion,
                retries: 0,
                rejectOnRateLimit: rejectLongRateLimit,
                makeRequest: transport.makeRequest,
              }).setToken(Redacted.value(options.token)),
            ),
            (created) =>
              Effect.sync(() => {
                created.clearHashSweeper();
                created.clearHandlerSweeper();
              }),
          );

          return yield* connectDiscordGateway({
            ...options,
            rest,
            gatewayUrl,
            queueCapacity: DISCORD_GATEWAY_QUEUE_CAPACITY,
          });
        },
      );

      return { connect };
    }),
  },
) {}
