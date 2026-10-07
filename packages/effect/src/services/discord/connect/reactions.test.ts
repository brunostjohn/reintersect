import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { DiscordRequestError } from "#errors/discord";
import { DiscordConnect } from "./service";
import {
  CONNECT_API,
  noContent,
  reply,
  sentCalls,
  stubDiscord,
  withDiscordConnect,
} from "./testing";

describe("DiscordConnect reactions and pins", () => {
  it.effect("adds and removes its own unicode and custom emoji reactions", () => {
    const stub = stubDiscord([noContent, noContent, noContent]);

    return Effect.gen(function* () {
      const discord = yield* DiscordConnect;

      yield* discord.addOwnReaction({ channelId: "C1", messageId: "M1", emoji: { name: "👍" } });
      yield* discord.addOwnReaction({
        channelId: "C1",
        messageId: "M1",
        emoji: { name: "party_blob", id: "E1" },
      });
      yield* discord.removeOwnReaction({ channelId: "C1", messageId: "M1", emoji: { name: "❤️" } });

      expect(sentCalls(stub.sent)).toEqual([
        `PUT ${CONNECT_API}/channels/C1/messages/M1/reactions/%F0%9F%91%8D/@me`,
        `PUT ${CONNECT_API}/channels/C1/messages/M1/reactions/party_blob%3AE1/@me`,
        `DELETE ${CONNECT_API}/channels/C1/messages/M1/reactions/%E2%9D%A4%EF%B8%8F/@me`,
      ]);
      expect(stub.sent[0]?.body).toBeUndefined();
      expect(stub.sent[0]?.headers).toMatchObject({ Authorization: "Bot connect-bot-token" });
    }).pipe(withDiscordConnect(stub));
  });

  it.effect("pins and unpins through the message pins routes", () => {
    const stub = stubDiscord([noContent, noContent]);

    return Effect.gen(function* () {
      const discord = yield* DiscordConnect;

      yield* discord.pinMessage({ channelId: "C1", messageId: "M1" });
      yield* discord.unpinMessage({ channelId: "C1", messageId: "M1" });

      expect(sentCalls(stub.sent)).toEqual([
        `PUT ${CONNECT_API}/channels/C1/messages/pins/M1`,
        `DELETE ${CONNECT_API}/channels/C1/messages/pins/M1`,
      ]);
    }).pipe(withDiscordConnect(stub));
  });

  it.effect("reports a reaction in an archived thread with its Discord code", () => {
    const stub = stubDiscord([() => reply(400, { message: "Thread is archived", code: 50_083 })]);

    return Effect.gen(function* () {
      const discord = yield* DiscordConnect;

      const error = yield* discord
        .addOwnReaction({ channelId: "T1", messageId: "M1", emoji: { name: "👍" } })
        .pipe(Effect.flip);

      expect(error).toStrictEqual(
        new DiscordRequestError({
          operation: "addOwnReaction",
          reason: "invalidRequest",
          status: 400,
          code: 50_083,
        }),
      );
      expect(stub.sent).toHaveLength(1);
    }).pipe(withDiscordConnect(stub));
  });
});
