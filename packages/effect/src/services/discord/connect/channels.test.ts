import type { DiscordMessageComponent } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { ButtonStyle, ComponentType, MessageFlags } from "discord-api-types/v10";
import { Effect, Option } from "effect";
import { DiscordRequestError } from "#errors/discord";
import { DiscordConnect } from "./service";
import {
  CONNECT_API,
  json,
  noContent,
  reply,
  sentCalls,
  sentJson,
  stubDiscord,
  withDiscordConnect,
} from "./testing";

const wireMessage = (id: string) => ({
  id,
  channel_id: "C1",
  type: 0,
  content: `message ${id}`,
  author: { id: "U1", username: "ada", global_name: "Ada", avatar: null },
  timestamp: "2026-10-01T10:00:00.000000+00:00",
});

const NO_MENTIONS = { parse: [], users: [], roles: [] };

describe("DiscordConnect channels", () => {
  it.effect("reads a text channel and a thread with its parent and archive state", () => {
    const stub = stubDiscord([
      json({ id: "C1", type: 0, guild_id: "G1", name: "general", parent_id: "CAT1" }),
      json({
        id: "T1",
        type: 11,
        guild_id: "G1",
        name: "Follow-up",
        parent_id: "C1",
        owner_id: "U1",
        applied_tags: ["TAG1"],
        thread_metadata: {
          archived: true,
          locked: false,
          archive_timestamp: "2026-10-01T00:00:00Z",
        },
      }),
    ]);

    return Effect.gen(function* () {
      const discord = yield* DiscordConnect;

      const channel = yield* discord.channel("C1");
      const thread = yield* discord.channel("T1");

      expect(channel).toMatchObject({
        id: "C1",
        type: 0,
        guildId: Option.some("G1"),
        parentId: Option.some("CAT1"),
        threadMetadata: Option.none(),
        appliedTags: [],
      });
      expect(thread).toMatchObject({
        id: "T1",
        type: 11,
        parentId: Option.some("C1"),
        ownerId: Option.some("U1"),
        appliedTags: ["TAG1"],
      });
      expect(Option.map(thread.threadMetadata, ({ archived }) => archived)).toEqual(
        Option.some(true),
      );
      expect(sentCalls(stub.sent)).toEqual([
        `GET ${CONNECT_API}/channels/C1`,
        `GET ${CONNECT_API}/channels/T1`,
      ]);
    }).pipe(withDiscordConnect(stub));
  });

  it.effect("reads one page of messages after a cursor and a single message", () => {
    const stub = stubDiscord([
      json([wireMessage("M3"), wireMessage("M2")]),
      json({ ...wireMessage("M2"), webhook_id: "W1", application_id: "app-1" }),
    ]);

    return Effect.gen(function* () {
      const discord = yield* DiscordConnect;

      const page = yield* discord.messages({ channelId: "C1", after: "M1", limit: 100 });
      const message = yield* discord.message({ channelId: "C1", messageId: "M2" });

      expect(page.map(({ id }) => id)).toEqual(["M3", "M2"]);
      expect(message).toMatchObject({
        id: "M2",
        webhookId: Option.some("W1"),
        applicationId: Option.some("app-1"),
      });
      expect(sentCalls(stub.sent)).toEqual([
        `GET ${CONNECT_API}/channels/C1/messages?limit=100&after=M1`,
        `GET ${CONNECT_API}/channels/C1/messages/M2`,
      ]);
    }).pipe(withDiscordConnect(stub));
  });

  it.effect("posts, edits and deletes a bot message with explicit mentions", () => {
    const stub = stubDiscord([
      json({ id: "M9", channel_id: "C1" }),
      json({ id: "M9", channel_id: "C1" }),
      noContent,
    ]);
    const components: ReadonlyArray<DiscordMessageComponent> = [
      {
        type: ComponentType.ActionRow,
        components: [
          {
            type: ComponentType.Button,
            style: ButtonStyle.Link,
            label: "Open",
            url: "https://rei.test/c/1",
          },
        ],
      },
    ];

    return Effect.gen(function* () {
      const discord = yield* DiscordConnect;

      const created = yield* discord.createBotMessage({
        channelId: "C1",
        content: "This channel is connected",
        components,
        allowedMentions: { users: ["U1"] },
        flags: MessageFlags.SuppressEmbeds,
      });
      const edited = yield* discord.editBotMessage({
        channelId: "C1",
        messageId: "M9",
        content: "This channel is connected to Acme",
        allowedMentions: { users: [] },
      });
      yield* discord.deleteBotMessage({ channelId: "C1", messageId: "M9" });

      expect(created).toEqual({ id: "M9", channelId: "C1" });
      expect(edited).toEqual({ id: "M9", channelId: "C1" });
      expect(sentCalls(stub.sent)).toEqual([
        `POST ${CONNECT_API}/channels/C1/messages`,
        `PATCH ${CONNECT_API}/channels/C1/messages/M9`,
        `DELETE ${CONNECT_API}/channels/C1/messages/M9`,
      ]);
      expect(sentJson(stub.sent[0])).toEqual({
        content: "This channel is connected",
        components,
        allowed_mentions: { parse: [], users: ["U1"], roles: [] },
        flags: 4,
      });
      expect(sentJson(stub.sent[1])).toEqual({
        content: "This channel is connected to Acme",
        allowed_mentions: NO_MENTIONS,
      });
      expect(stub.sent[0]?.headers).toMatchObject({ Authorization: "Bot connect-bot-token" });
    }).pipe(withDiscordConnect(stub));
  });

  it.effect("caps explicit user mentions at one hundred", () => {
    const stub = stubDiscord([json({ id: "M9", channel_id: "C1" })]);
    const users = Array.from({ length: 120 }, (_, index) => `U${index}`);

    return Effect.gen(function* () {
      const discord = yield* DiscordConnect;

      yield* discord.createBotMessage({
        channelId: "C1",
        content: "hi",
        allowedMentions: { users },
      });

      expect(sentJson(stub.sent[0])).toMatchObject({
        allowed_mentions: { parse: [], users: users.slice(0, 100), roles: [] },
      });
    }).pipe(withDiscordConnect(stub));
  });

  it.effect("creates a forum post as the bot with its tags", () => {
    const stub = stubDiscord([
      json({ id: "T7", type: 11, message: { id: "T7", channel_id: "T7" } }),
    ]);

    return Effect.gen(function* () {
      const discord = yield* DiscordConnect;

      const post = yield* discord.createForumPost({
        channelId: "F1",
        name: "This forum is connected to Acme",
        message: { content: "Replies here are shared", allowedMentions: { users: [] } },
        appliedTags: ["TAG1"],
      });

      expect(post).toEqual({ threadId: "T7", messageId: "T7" });
      expect(sentCalls(stub.sent)).toEqual([`POST ${CONNECT_API}/channels/F1/threads`]);
      expect(sentJson(stub.sent[0])).toEqual({
        name: "This forum is connected to Acme",
        message: { content: "Replies here are shared", allowed_mentions: NO_MENTIONS },
        applied_tags: ["TAG1"],
      });
    }).pipe(withDiscordConnect(stub));
  });

  it.effect("starts a thread from a message and reports a tag the forum requires", () => {
    const stub = stubDiscord([
      json({ id: "M2", type: 11, parent_id: "C1" }),
      () => reply(400, { message: "A tag is required", code: 40_067 }),
    ]);

    return Effect.gen(function* () {
      const discord = yield* DiscordConnect;

      const threadId = yield* discord.startThreadFromMessage({
        channelId: "C1",
        messageId: "M2",
        name: "Shipping plan",
        autoArchiveMinutes: 10_080,
      });
      const untagged = yield* discord
        .createForumPost({
          channelId: "F1",
          name: "Untagged",
          message: { content: "hi", allowedMentions: { users: [] } },
          appliedTags: [],
        })
        .pipe(Effect.flip);

      expect(threadId).toBe("M2");
      expect(sentCalls(stub.sent)[0]).toBe(`POST ${CONNECT_API}/channels/C1/messages/M2/threads`);
      expect(sentJson(stub.sent[0])).toEqual({
        name: "Shipping plan",
        auto_archive_duration: 10_080,
      });
      expect(untagged).toStrictEqual(
        new DiscordRequestError({
          operation: "createForumPost",
          reason: "invalidRequest",
          status: 400,
          code: 40_067,
        }),
      );
    }).pipe(withDiscordConnect(stub));
  });

  it.effect("returns the existing thread when the message already has one", () => {
    const stub = stubDiscord([
      () =>
        reply(400, {
          message: "A thread has already been created for this message",
          code: 160_004,
        }),
      () => reply(403, { message: "Missing Permissions", code: 50_013 }),
    ]);

    return Effect.gen(function* () {
      const discord = yield* DiscordConnect;

      const threadId = yield* discord.startThreadFromMessage({
        channelId: "C1",
        messageId: "M2",
        name: "Shipping plan",
        autoArchiveMinutes: 1440,
      });
      const forbidden = yield* discord
        .startThreadFromMessage({
          channelId: "C1",
          messageId: "M3",
          name: "Shipping plan",
          autoArchiveMinutes: 1440,
        })
        .pipe(Effect.flip);

      expect(threadId).toBe("M2");
      expect(forbidden).toStrictEqual(
        new DiscordRequestError({
          operation: "startThreadFromMessage",
          reason: "forbidden",
          status: 403,
          code: 50_013,
        }),
      );
      expect(stub.sent).toHaveLength(2);
    }).pipe(withDiscordConnect(stub));
  });

  it.effect("unarchives and renames a thread, sending only the fields given", () => {
    const stub = stubDiscord([json({ id: "T1" }), json({ id: "T1" })]);

    return Effect.gen(function* () {
      const discord = yield* DiscordConnect;

      yield* discord.modifyThread({ threadId: "T1", archived: false });
      yield* discord.modifyThread({ threadId: "T1", name: "Renamed" });

      expect(sentCalls(stub.sent)).toEqual([
        `PATCH ${CONNECT_API}/channels/T1`,
        `PATCH ${CONNECT_API}/channels/T1`,
      ]);
      expect(sentJson(stub.sent[0])).toEqual({ archived: false });
      expect(sentJson(stub.sent[1])).toEqual({ name: "Renamed" });
    }).pipe(withDiscordConnect(stub));
  });
});
