import type { DiscordCommandDefinition } from "./types";
import { describe, expect, it } from "@effect/vitest";
import {
  ApplicationCommandOptionType,
  ApplicationIntegrationType,
  InteractionContextType,
  InteractionResponseType,
  MessageFlags,
} from "discord-api-types/v10";
import { Effect, Redacted } from "effect";
import { DiscordConnect } from "./service";
import {
  CONNECT_API,
  json,
  noContent,
  sentCalls,
  sentJson,
  stubDiscord,
  withDiscordConnect,
} from "./testing";

const TOKEN = Redacted.make("interaction-token");

describe("DiscordConnect interactions", () => {
  it.effect("answers an interaction and edits the original response without bot auth", () => {
    const stub = stubDiscord([noContent, json({ id: "M1", channel_id: "C1" })]);

    return Effect.gen(function* () {
      const discord = yield* DiscordConnect;

      yield* discord.interactionCallback({
        id: "I1",
        token: TOKEN,
        body: {
          type: InteractionResponseType.DeferredChannelMessageWithSource,
          data: { flags: MessageFlags.Ephemeral },
        },
      });
      const edited = yield* discord.editOriginalInteractionResponse({
        token: TOKEN,
        body: { content: "Connected", allowed_mentions: { parse: [] } },
      });

      expect(edited).toEqual({ id: "M1", channelId: "C1" });
      expect(sentCalls(stub.sent)).toEqual([
        `POST ${CONNECT_API}/interactions/I1/interaction-token/callback`,
        `PATCH ${CONNECT_API}/webhooks/app-1/interaction-token/messages/@original`,
      ]);
      expect(sentJson(stub.sent[0])).toEqual({ type: 5, data: { flags: 64 } });
      expect(sentJson(stub.sent[1])).toEqual({
        content: "Connected",
        allowed_mentions: { parse: [] },
      });
      expect(stub.sent[0]?.headers).not.toHaveProperty("Authorization");
      expect(stub.sent[1]?.headers).not.toHaveProperty("Authorization");
    }).pipe(withDiscordConnect(stub));
  });

  it.effect("overwrites the global commands as the bot", () => {
    const stub = stubDiscord([
      json([{ id: "CMD1", application_id: "app-1", name: "reintersect", type: 1 }]),
    ]);
    const commands: ReadonlyArray<DiscordCommandDefinition> = [
      {
        name: "reintersect",
        description: "Connect this channel to Reintersect",
        contexts: [InteractionContextType.Guild],
        integration_types: [ApplicationIntegrationType.GuildInstall],
        options: [
          {
            type: ApplicationCommandOptionType.Subcommand,
            name: "status",
            description: "Show the connection",
          },
        ],
      },
    ];

    return Effect.gen(function* () {
      const discord = yield* DiscordConnect;

      const registered = yield* discord.bulkOverwriteGlobalCommands(commands);

      expect(registered).toEqual([{ id: "CMD1", name: "reintersect" }]);
      expect(sentCalls(stub.sent)).toEqual([`PUT ${CONNECT_API}/applications/app-1/commands`]);
      expect(sentJson(stub.sent[0])).toEqual(commands);
      expect(stub.sent[0]?.headers).toMatchObject({ Authorization: "Bot connect-bot-token" });
    }).pipe(withDiscordConnect(stub));
  });
});
