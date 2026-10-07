import type { DiscordGatewayManagerOptions } from "./types";
import { SimpleShardingStrategy, WebSocketManager } from "@discordjs/ws";
import { Option } from "effect";

export const DISCORD_GATEWAY_SHARD_ID = 0;

const DISCORD_GATEWAY_SHARD_COUNT = 1;

export class DiscordGatewayManager extends WebSocketManager {
  readonly #gatewayUrl: Option.Option<string>;

  constructor({
    rest,
    token,
    intents,
    gatewayUrl,
    retrieveSession,
    updateSession,
  }: DiscordGatewayManagerOptions) {
    super({
      rest,
      token,
      intents,
      shardCount: DISCORD_GATEWAY_SHARD_COUNT,
      shardIds: [DISCORD_GATEWAY_SHARD_ID],
      compression: null,
      buildStrategy: (manager) => new SimpleShardingStrategy(manager),
      retrieveSessionInfo: retrieveSession,
      updateSessionInfo: (_shardId, session) => updateSession(session),
    });

    this.#gatewayUrl = gatewayUrl;
  }

  override async fetchGatewayInformation(force = false) {
    const information = await super.fetchGatewayInformation(force);

    return Option.match(this.#gatewayUrl, {
      onNone: () => information,
      onSome: (url) => ({ ...information, url }),
    });
  }
}
