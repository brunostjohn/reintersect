import type {
  DiscordEmulatorState,
  EmulatedDiscordInteraction,
} from "#testFixtures/discordEmulator/types";
import { HttpServerRequest } from "@effect/platform";
import { ComponentType, InteractionType } from "discord-api-types/v10";
import { Clock, Effect, Either, Encoding, Match, Option } from "effect";
import { channelPermissions } from "#testFixtures/discordEmulator/access";
import { DISCORD_EMULATOR_CONNECT_APP } from "#testFixtures/discordEmulator/apps";
import { mintId } from "#testFixtures/discordEmulator/snowflake";
import { findChannel, findMember, findUser, transition } from "#testFixtures/discordEmulator/state";
import { wireUser } from "#testFixtures/discordEmulator/wire";
import { backendUrl } from "#utils/appUrl";

const ED25519 = { name: "Ed25519" } as const;

const INTERACTIONS_PATH = "/connect/discord/interactions";

const INTERACTION_TOKEN_PREFIX = "emulated-discord-interaction-token-";

const CHAT_INPUT_COMMAND = 1;

interface InteractionOrigin {
  readonly as: string;
  readonly channelId: string;
}

export interface DiscordEmulatorPing {
  readonly kind: "ping";
}

export interface DiscordEmulatorCommand extends InteractionOrigin {
  readonly kind: "command";
  readonly name: string;
  readonly options?: ReadonlyArray<unknown>;
}

export interface DiscordEmulatorComponent extends InteractionOrigin {
  readonly kind: "component";
  readonly customId: string;
  readonly messageId: string;
}

export type DiscordEmulatorInteractionSeed =
  | DiscordEmulatorPing
  | DiscordEmulatorCommand
  | DiscordEmulatorComponent;

export interface DiscordEmulatorSigningKey {
  readonly privateKey: CryptoKey;
  readonly publicKeyHex: string;
}

interface SignInteractionOptions {
  readonly privateKey: CryptoKey;
  readonly payload: unknown;
}

const originOf = (state: DiscordEmulatorState, { as, channelId }: InteractionOrigin) =>
  Either.gen(function* () {
    const channel = yield* findChannel(state, channelId);
    const user = yield* findUser(state, as);
    const member = yield* findMember(state, { guildId: channel.guildId, userId: as });

    return {
      guild_id: channel.guildId,
      channel_id: channel.id,
      channel: {
        id: channel.id,
        type: channel.type,
        name: channel.name,
        parent_id: Option.getOrNull(channel.parentId),
      },
      member: {
        user: wireUser(user),
        nick: Option.getOrNull(member.nick),
        roles: member.roleIds,
        permissions: channelPermissions({ state, channel, userId: as }).toString(),
      },
      app_permissions: channelPermissions({
        state,
        channel,
        userId: DISCORD_EMULATOR_CONNECT_APP.clientId,
      }).toString(),
    };
  });

export const draftInteraction =
  (seed: DiscordEmulatorInteractionSeed) => (state: DiscordEmulatorState) =>
    Either.gen(function* () {
      const [id, minted] = mintId(state);
      const [commandId, numbered] = mintId(minted);
      const token = `${INTERACTION_TOKEN_PREFIX}${id}`;

      const envelope = {
        id,
        token,
        application_id: DISCORD_EMULATOR_CONNECT_APP.clientId,
        version: 1,
      };
      const payload = yield* Match.value(seed).pipe(
        Match.when({ kind: "ping" }, () =>
          Either.right({ ...envelope, type: InteractionType.Ping }),
        ),
        Match.when({ kind: "command" }, (command) =>
          Either.map(originOf(state, command), (origin) => ({
            ...envelope,
            ...origin,
            type: InteractionType.ApplicationCommand,
            data: {
              id: commandId,
              name: command.name,
              type: CHAT_INPUT_COMMAND,
              options: command.options ?? [],
            },
          })),
        ),
        Match.when({ kind: "component" }, (component) =>
          Either.map(originOf(state, component), (origin) => ({
            ...envelope,
            ...origin,
            type: InteractionType.MessageComponent,
            data: { custom_id: component.customId, component_type: ComponentType.Button },
            message: { id: component.messageId, channel_id: component.channelId },
          })),
        ),
        Match.exhaustive,
      );
      const issued: EmulatedDiscordInteraction = Match.value(seed).pipe(
        Match.when({ kind: "ping" }, () => ({ id, token, channelId: "", guildId: "" })),
        Match.orElse(({ channelId }) => ({
          id,
          token,
          channelId,
          guildId: Either.match(findChannel(state, channelId), {
            onLeft: () => "",
            onRight: ({ guildId }) => guildId,
          }),
        })),
      );

      return transition(
        { ...numbered, interactions: [...numbered.interactions, issued] },
        { id, token, payload },
      );
    });

export const makeSigningKey = Effect.gen(function* () {
  const pair = yield* Effect.promise(() =>
    crypto.subtle.generateKey(ED25519, true, ["sign", "verify"]),
  );
  const raw = yield* Effect.promise(() => crypto.subtle.exportKey("raw", pair.publicKey));

  return {
    privateKey: pair.privateKey,
    publicKeyHex: Encoding.encodeHex(new Uint8Array(raw)),
  } satisfies DiscordEmulatorSigningKey;
});

export const signInteraction = Effect.fn("discordEmulator.signInteraction")(function* ({
  privateKey,
  payload,
}: SignInteractionOptions) {
  const body = JSON.stringify(payload);
  const timestamp = String(Math.floor((yield* Clock.currentTimeMillis) / 1000));

  const signature = yield* Effect.promise(() =>
    crypto.subtle.sign(ED25519, privateKey, new TextEncoder().encode(`${timestamp}${body}`)),
  );

  return HttpServerRequest.fromWeb(
    new Request(new URL(INTERACTIONS_PATH, backendUrl), {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-signature-ed25519": Encoding.encodeHex(new Uint8Array(signature)),
        "x-signature-timestamp": timestamp,
      },
      body,
    }),
  );
});
