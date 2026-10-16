import { describe, expect, it } from "@effect/vitest";
import { MessageFlags, PermissionFlagsBits, Routes } from "discord-api-types/v10";
import { Array, Effect, Option, Redacted, Schema } from "effect";
import { DiscordWebhookSchema } from "#services/discord/connect/schema";
import { DiscordCreatedMessageSchema } from "#services/discord/schema";
import { DISCORD_EMULATOR_CONNECT_APP } from "#testFixtures/discordEmulator/apps";
import { DiscordEmulator } from "#testFixtures/discordEmulator/emulator";
import { DiscordEmulatorTestLayer } from "#testFixtures/discordEmulator/layer";
import { seedDiscordEmulatorGuild } from "#testFixtures/discordEmulator/scenario";
import { emulatedRest } from "#testFixtures/discordEmulator/testing";

const BOT_ID = DISCORD_EMULATOR_CONNECT_APP.clientId;

const ALLOWED_MENTIONS = { parse: [], users: [], roles: [] };

const webhookIn = (channelId: string) =>
  Effect.gen(function* () {
    const rest = yield* emulatedRest;

    const webhook = yield* Effect.flatMap(
      rest.post({
        route: Routes.channelWebhooks(channelId),
        body: { name: "Reintersect Connect" },
      }),
      Schema.decodeUnknown(DiscordWebhookSchema),
    );
    const route = Routes.webhook(webhook.id, Redacted.value(webhook.token));

    return {
      rest,
      webhook,
      route,
      messageRoute: (messageId: string) =>
        Routes.webhookMessage(webhook.id, Redacted.value(webhook.token), messageId),
      execute: (body: unknown, query: Readonly<Record<string, string | boolean>> = {}) =>
        Effect.flatMap(
          rest.post({ route, authorization: "", query: { wait: true, ...query }, body }),
          Schema.decodeUnknown(DiscordCreatedMessageSchema),
        ),
    };
  });

describe("Discord emulator webhooks", () => {
  it.scoped("creates a webhook only where the bot may manage webhooks", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;

      const { channels } = yield* seedDiscordEmulatorGuild;

      const { rest, webhook } = yield* webhookIn(channels.launch.id);

      yield* emulator.setOverwrites({
        channelId: channels.news.id,
        overwrites: [{ id: BOT_ID, type: "member", deny: PermissionFlagsBits.ManageWebhooks }],
      });

      const refused = yield* Effect.flip(
        rest.post({ route: Routes.channelWebhooks(channels.news.id), body: { name: "Connect" } }),
      );
      const reserved = yield* Effect.flip(
        rest.post({ route: Routes.channelWebhooks(channels.launch.id), body: { name: "discord" } }),
      );

      expect(refused).toMatchObject({ status: 403, code: 50_013 });
      expect(reserved).toMatchObject({ status: 400, code: 50_035 });
      expect(yield* emulator.webhooks(channels.launch.id)).toMatchObject([
        { id: webhook.id, applicationId: BOT_ID, name: "Reintersect Connect" },
      ]);
    }).pipe(Effect.provide(DiscordEmulatorTestLayer)),
  );

  it.scoped("posts as a person with the override, mentions and flags it was given", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;

      const { people, channels } = yield* seedDiscordEmulatorGuild;

      const { rest, route, execute } = yield* webhookIn(channels.launch.id);
      const posted = yield* execute({
        content: `Shipping <@${people.grace.id}>`,
        username: "Ada Lovelace",
        avatar_url: "https://cdn.reintersect.test/ada.png",
        allowed_mentions: ALLOWED_MENTIONS,
        flags: MessageFlags.SuppressEmbeds,
      });
      const silent = yield* rest.post({
        route,
        authorization: "",
        body: { content: "No reply wanted", username: "Ada Lovelace" },
      });
      const flagged = yield* Effect.flip(
        execute({ content: "hidden", username: "Ada Lovelace", flags: MessageFlags.Ephemeral }),
      );
      const reserved = yield* Effect.flip(execute({ content: "hi", username: "Clyde" }));

      const [first, second] = yield* emulator.webhookMessages(channels.launch.id);

      expect(posted.channelId).toBe(channels.launch.id);
      expect(silent).toBeInstanceOf(ArrayBuffer);
      expect(flagged).toMatchObject({ status: 400, code: 50_035 });
      expect(reserved).toMatchObject({ status: 400, code: 50_035 });
      expect(first).toMatchObject({
        id: posted.id,
        content: `Shipping <@${people.grace.id}>`,
        mentionIds: [],
        flags: MessageFlags.SuppressEmbeds,
        allowedMentions: Option.some(ALLOWED_MENTIONS),
        applicationId: Option.some(BOT_ID),
      });
      expect(first.webhook).toStrictEqual(
        Option.some({
          webhookId: first.authorId,
          username: "Ada Lovelace",
          avatarUrl: Option.some("https://cdn.reintersect.test/ada.png"),
        }),
      );
      expect(second.content).toBe("No reply wanted");
    }).pipe(Effect.provide(DiscordEmulatorTestLayer)),
  );

  it.scoped("opens a forum post whose thread id is its starter message id", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;

      const { channels } = yield* seedDiscordEmulatorGuild;

      const { execute } = yield* webhookIn(channels.triage.id);
      const [urgent] = channels.triage.availableTags;
      const body = { content: "The deploy is stuck", username: "Grace Hopper" };

      const untagged = yield* Effect.flip(execute({ ...body, thread_name: "Deploy" }));

      const unknownTag = yield* Effect.flip(
        execute({ ...body, thread_name: "Deploy", applied_tags: ["404"] }),
      );
      const untargeted = yield* Effect.flip(execute(body));
      const post = yield* execute({ ...body, thread_name: "Deploy", applied_tags: [urgent.id] });
      const reply = yield* execute(
        { content: "On it", username: "Ada Lovelace" },
        { thread_id: post.id },
      );
      const both = yield* Effect.flip(
        execute({ ...body, thread_name: "Again" }, { thread_id: post.id }),
      );

      const [thread] = yield* emulator.threads(channels.triage.id);

      expect(untagged).toMatchObject({ status: 400, code: 40_067 });
      expect(unknownTag).toMatchObject({ status: 400, code: 50_035 });
      expect(untargeted).toMatchObject({ status: 400, code: 220_001 });
      expect(both).toMatchObject({ status: 400, code: 220_002 });
      expect(post.channelId).toBe(post.id);
      expect(thread).toMatchObject({ id: post.id, name: "Deploy" });
      expect(Option.map(thread.thread, ({ appliedTags }) => appliedTags)).toStrictEqual(
        Option.some([urgent.id]),
      );
      expect(reply.channelId).toBe(post.id);
      expect(Array.map(yield* emulator.messages(post.id), ({ content }) => content)).toStrictEqual([
        "The deploy is stuck",
        "On it",
      ]);
    }).pipe(Effect.provide(DiscordEmulatorTestLayer)),
  );

  it.scoped("refuses thread names outside forums and threads of other channels", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;

      const { people, channels } = yield* seedDiscordEmulatorGuild;

      const { execute } = yield* webhookIn(channels.launch.id);
      const elsewhere = yield* emulator.seedThread({
        parentId: channels.news.id,
        name: "Elsewhere",
        ownerId: people.ada.id,
      });

      const named = yield* Effect.flip(
        execute({ content: "hi", username: "Ada", thread_name: "Nope" }),
      );
      const foreign = yield* Effect.flip(
        execute({ content: "hi", username: "Ada" }, { thread_id: elsewhere.id }),
      );

      expect(named).toMatchObject({ status: 400, code: 220_003 });
      expect(foreign).toMatchObject({ status: 404, code: 10_003 });
    }).pipe(Effect.provide(DiscordEmulatorTestLayer)),
  );

  it.scoped("edits and deletes its own messages inside a thread", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;

      const { people, channels } = yield* seedDiscordEmulatorGuild;

      const { rest, execute, messageRoute } = yield* webhookIn(channels.launch.id);
      const anchor = yield* emulator.post({
        as: people.grace.id,
        channelId: channels.launch.id,
        content: "Can we ship?",
      });
      const thread = yield* emulator.startThread({
        as: people.grace.id,
        channelId: channels.launch.id,
        messageId: anchor.id,
        name: "Ship it",
      });
      const reply = yield* execute(
        { content: "Yes", username: "Ada Lovelace" },
        { thread_id: thread.id },
      );

      const unthreaded = yield* Effect.flip(
        rest.patch({ route: messageRoute(reply.id), authorization: "", body: { content: "No" } }),
      );
      const foreign = yield* Effect.flip(
        rest.patch({
          route: messageRoute(anchor.id),
          authorization: "",
          body: { content: "Not mine" },
        }),
      );

      yield* rest.patch({
        route: messageRoute(reply.id),
        authorization: "",
        query: { thread_id: thread.id },
        body: { content: "Yes, today", allowed_mentions: ALLOWED_MENTIONS },
      });

      const edited = yield* emulator.message(thread.id, reply.id);

      yield* rest.delete({
        route: messageRoute(reply.id),
        authorization: "",
        query: { thread_id: thread.id },
      });

      const again = yield* Effect.flip(
        rest.delete({
          route: messageRoute(reply.id),
          authorization: "",
          query: { thread_id: thread.id },
        }),
      );

      expect(unthreaded).toMatchObject({ status: 404, code: 10_008 });
      expect(foreign).toMatchObject({ status: 404, code: 10_008 });
      expect(Option.map(edited, ({ content }) => content)).toStrictEqual(Option.some("Yes, today"));
      expect(Option.flatMap(edited, ({ editedTimestamp }) => editedTimestamp)).not.toStrictEqual(
        Option.none(),
      );
      expect(again).toMatchObject({ status: 404, code: 10_008 });
      expect(yield* emulator.messages(thread.id)).toStrictEqual([]);
    }).pipe(Effect.provide(DiscordEmulatorTestLayer)),
  );

  it.scoped("answers a deleted or forged webhook the way Discord does", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;

      const { channels } = yield* seedDiscordEmulatorGuild;

      const { rest, webhook, route, execute } = yield* webhookIn(channels.launch.id);
      const forged = yield* Effect.flip(
        rest.post({
          route: Routes.webhook(webhook.id, "forged"),
          authorization: "",
          body: { content: "hi" },
        }),
      );

      yield* rest.delete({ route: Routes.webhook(webhook.id) });

      const gone = yield* Effect.flip(execute({ content: "hi", username: "Ada" }));
      const twice = yield* Effect.flip(rest.delete({ route: Routes.webhook(webhook.id) }));

      expect(forged).toMatchObject({ status: 401, code: 50_027 });
      expect(gone).toMatchObject({ status: 404, code: 10_015 });
      expect(twice).toMatchObject({ status: 404, code: 10_015 });
      expect(yield* emulator.webhooks(channels.launch.id)).toStrictEqual([]);
      expect(route).toContain(webhook.id);
    }).pipe(Effect.provide(DiscordEmulatorTestLayer)),
  );

  it.scoped("retains, replaces, and clears webhook attachments on edit", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;

      const { channels } = yield* seedDiscordEmulatorGuild;

      const { rest, route, messageRoute } = yield* webhookIn(channels.launch.id);

      const created = yield* Effect.flatMap(
        rest.post({
          route,
          authorization: "",
          query: { wait: true },
          body: { username: "Ada Lovelace" },
          files: [{ name: "plan.txt", data: Buffer.from("ship"), contentType: "text/plain" }],
        }),
        Schema.decodeUnknown(DiscordCreatedMessageSchema),
      );

      const [original] = yield* emulator.webhookMessages(channels.launch.id);
      const originalAttachment = original?.attachments[0];

      if (originalAttachment === undefined) throw new Error("Expected the initial attachment");

      yield* rest.patch({
        route: messageRoute(created.id),
        authorization: "",
        body: { content: "Still attached" },
      });

      const retained = yield* emulator.message(channels.launch.id, created.id);

      expect(Option.map(retained, ({ attachments }) => attachments)).toStrictEqual(
        Option.some([originalAttachment]),
      );

      yield* rest.patch({
        route: messageRoute(created.id),
        authorization: "",
        body: {
          content: "Keep both",
          attachments: [{ id: originalAttachment.id }, { id: 0, filename: "added.txt" }],
        },
        files: [{ name: "added.txt", data: Buffer.from("more"), contentType: "text/plain" }],
      });

      const [withBoth] = yield* emulator.webhookMessages(channels.launch.id);

      expect(withBoth?.attachments).toMatchObject([
        originalAttachment,
        { filename: "added.txt", size: 4, contentType: Option.some("text/plain") },
      ]);

      yield* rest.patch({
        route: messageRoute(created.id),
        authorization: "",
        body: { attachments: [{ id: 0, filename: "replacement.txt" }] },
        files: [{ name: "replacement.txt", data: Buffer.from("new"), contentType: "text/plain" }],
      });

      const replaced = yield* emulator.message(channels.launch.id, created.id);

      expect(Option.map(replaced, ({ attachments }) => attachments)).toMatchObject(
        Option.some([
          { filename: "replacement.txt", size: 3, contentType: Option.some("text/plain") },
        ]),
      );

      yield* rest.patch({
        route: messageRoute(created.id),
        authorization: "",
        body: { attachments: [] },
      });

      const cleared = yield* emulator.message(channels.launch.id, created.id);

      expect(Option.map(cleared, ({ attachments }) => attachments)).toStrictEqual(Option.some([]));
    }).pipe(Effect.provide(DiscordEmulatorTestLayer)),
  );
});
