import { describe, expect, it } from "@effect/vitest";
import {
  GatewayCloseCodes,
  GatewayDispatchEvents,
  GatewayIntentBits,
  GatewayOpcodes,
  Routes,
} from "discord-api-types/v10";
import { Array, Data, Effect, Option, Queue, Redacted, Schema } from "effect";
import { CONNECT_GATEWAY_INTENTS } from "#services/discord/connect/permissions";
import { DiscordGatewayBotSchema, DiscordWebhookSchema } from "#services/discord/connect/schema";
import { DISCORD_EMULATOR_CONNECT_APP } from "#testFixtures/discordEmulator/apps";
import { DiscordEmulator } from "#testFixtures/discordEmulator/emulator";
import { DiscordGatewayEmulator } from "#testFixtures/discordEmulator/gateway";
import { DiscordGatewayEmulatorTestLayer } from "#testFixtures/discordEmulator/layer";
import { seedDiscordEmulatorGuild } from "#testFixtures/discordEmulator/scenario";
import { emulatedRest } from "#testFixtures/discordEmulator/testing";

const RESUMABLE_CLOSE = 4000;

const NORMAL_CLOSE = 1000;

const LARGE_GUILD_MEMBERS = 2100;

type Incoming = Data.TaggedEnum<{
  Frame: { readonly text: string };
  Closed: { readonly code: number };
}>;

const Incoming = Data.taggedEnum<Incoming>();

const Frame = Schema.parseJson(
  Schema.Struct({
    op: Schema.Number,
    t: Schema.optionalWith(Schema.String, { nullable: true, as: "Option" }),
    s: Schema.optionalWith(Schema.Number, { nullable: true, as: "Option" }),
    d: Schema.optional(Schema.Unknown),
  }),
);

const Ready = Schema.Struct({ session_id: Schema.String, resume_gateway_url: Schema.String });

const Chunk = Schema.Struct({
  members: Schema.Array(Schema.Unknown),
  chunk_index: Schema.Number,
  chunk_count: Schema.Number,
});

const connect = Effect.gen(function* () {
  const { url } = yield* DiscordGatewayEmulator;

  const incoming = yield* Queue.unbounded<Incoming>();

  const socket = yield* Effect.acquireRelease(
    Effect.async<WebSocket>((resume) => {
      const opened = new WebSocket(`${url}/?v=10&encoding=json`);

      opened.addEventListener("message", ({ data }) =>
        Queue.unsafeOffer(incoming, Incoming.Frame({ text: String(data) })),
      );
      opened.addEventListener("close", ({ code }) =>
        Queue.unsafeOffer(incoming, Incoming.Closed({ code })),
      );
      opened.addEventListener("open", () => resume(Effect.succeed(opened)));
    }),
    (opened) => Effect.sync(() => opened.close()),
  );

  const frame = Queue.take(incoming).pipe(
    Effect.flatMap(
      Incoming.$match({
        Frame: ({ text }) => Schema.decodeUnknown(Frame)(text),
        Closed: ({ code }) => Effect.dieMessage(`The gateway closed with ${code}`),
      }),
    ),
  );
  const send = (op: number, d: unknown) =>
    Effect.sync(() => socket.send(JSON.stringify({ op, d })));

  return {
    frame,
    send,
    dispatch: Effect.map(frame, ({ t, s, d }) => ({
      type: Option.getOrElse(t, () => ""),
      sequence: Option.getOrElse(s, () => 0),
      data: d,
    })),
    closed: Queue.take(incoming).pipe(
      Effect.flatMap(
        Incoming.$match({
          Frame: ({ text }) => Effect.dieMessage(`Expected a close, received ${text}`),
          Closed: ({ code }) => Effect.succeed(code),
        }),
      ),
    ),
    close: (code: number) => Effect.sync(() => socket.close(code)),
    identify: (
      intents: number = CONNECT_GATEWAY_INTENTS,
      token = DISCORD_EMULATOR_CONNECT_APP.botToken,
    ) =>
      send(GatewayOpcodes.Identify, {
        token,
        intents,
        properties: { os: "linux", browser: "reintersect", device: "reintersect" },
      }),
  };
});

const identified = Effect.gen(function* () {
  const client = yield* connect;

  yield* client.frame;
  yield* client.identify();

  const ready = yield* Effect.flatMap(client.dispatch, ({ data }) =>
    Schema.decodeUnknown(Ready)(data),
  );
  const guild = yield* client.dispatch;

  return { ...client, ready, guild };
});

describe("Discord gateway emulator", () => {
  it.scopedLive("greets, identifies and acknowledges heartbeats", () =>
    Effect.gen(function* () {
      const gateway = yield* DiscordGatewayEmulator;

      const rest = yield* emulatedRest;
      const { guild, channels } = yield* seedDiscordEmulatorGuild;
      const client = yield* connect;

      const hello = yield* client.frame;
      const advertised = yield* Effect.flatMap(
        rest.get({ route: Routes.gatewayBot() }),
        Schema.decodeUnknown(DiscordGatewayBotSchema),
      );

      yield* client.identify();

      const ready = yield* client.dispatch;
      const created = yield* client.dispatch;

      yield* client.send(GatewayOpcodes.Heartbeat, ready.sequence);

      const ack = yield* client.frame;
      const { sessions } = yield* gateway.state;

      expect(hello).toMatchObject({
        op: GatewayOpcodes.Hello,
        d: { heartbeat_interval: 45_000 },
      });
      expect(advertised.url).toBe(gateway.url);
      expect(ready).toMatchObject({
        type: GatewayDispatchEvents.Ready,
        sequence: 1,
        data: {
          v: 10,
          user: { id: DISCORD_EMULATOR_CONNECT_APP.clientId, bot: true },
          guilds: [{ id: guild.id, unavailable: true }],
          resume_gateway_url: gateway.url,
        },
      });
      expect(created).toMatchObject({
        type: GatewayDispatchEvents.GuildCreate,
        sequence: 2,
        data: { id: guild.id, members: [{ user: { id: DISCORD_EMULATOR_CONNECT_APP.clientId } }] },
      });
      expect(created.data).toHaveProperty("channels");
      expect(JSON.stringify(created.data)).toContain(channels.launch.id);
      expect(ack.op).toBe(GatewayOpcodes.HeartbeatAck);
      expect(sessions).toMatchObject([{ sequence: 2, intents: CONNECT_GATEWAY_INTENTS }]);
    }).pipe(Effect.provide(DiscordGatewayEmulatorTestLayer)),
  );

  it.scopedLive("dispatches what people, the bot and its webhook do", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;
      const gateway = yield* DiscordGatewayEmulator;

      const rest = yield* emulatedRest;
      const { guild, people, channels } = yield* seedDiscordEmulatorGuild;
      const client = yield* identified;

      const posted = yield* emulator.post({
        as: people.grace.id,
        channelId: channels.launch.id,
        content: "Can we ship?",
      });
      const create = yield* client.dispatch;

      yield* rest.put({
        route: Routes.channelMessageOwnReaction(
          channels.launch.id,
          posted.id,
          encodeURIComponent("👍"),
        ),
      });

      const reaction = yield* client.dispatch;

      yield* emulator.startThread({
        as: people.grace.id,
        channelId: channels.launch.id,
        messageId: posted.id,
        name: "Ship it",
      });

      const threadCreate = yield* client.dispatch;
      const flagged = yield* client.dispatch;
      const webhook = yield* Effect.flatMap(
        rest.post({ route: Routes.channelWebhooks(channels.ideas.id), body: { name: "Connect" } }),
        Schema.decodeUnknown(DiscordWebhookSchema),
      );
      const webhooksUpdate = yield* client.dispatch;

      yield* rest.post({
        route: Routes.webhook(webhook.id, Redacted.value(webhook.token)),
        authorization: "",
        body: { content: "An idea", username: "Ada Lovelace", thread_name: "Idea" },
      });

      const postCreate = yield* client.dispatch;
      const starter = yield* client.dispatch;

      yield* emulator.edit({
        channelId: channels.launch.id,
        messageId: posted.id,
        content: "Ship?",
      });
      yield* emulator.remove({ channelId: channels.launch.id, messageId: posted.id });
      yield* gateway.dispatch("GUILD_ROLE_UPDATE", { guild_id: guild.id });

      const update = yield* client.dispatch;
      const removal = yield* client.dispatch;
      const custom = yield* client.dispatch;

      expect(create).toMatchObject({
        type: GatewayDispatchEvents.MessageCreate,
        sequence: 3,
        data: {
          id: posted.id,
          guild_id: guild.id,
          channel_id: channels.launch.id,
          content: "Can we ship?",
          author: { id: people.grace.id },
          member: { roles: [] },
        },
      });
      expect(reaction).toMatchObject({
        type: GatewayDispatchEvents.MessageReactionAdd,
        sequence: 4,
        data: {
          user_id: DISCORD_EMULATOR_CONNECT_APP.clientId,
          message_id: posted.id,
          message_author_id: people.grace.id,
          emoji: { id: null, name: "👍" },
        },
      });
      expect(threadCreate).toMatchObject({
        type: GatewayDispatchEvents.ThreadCreate,
        data: { id: posted.id, parent_id: channels.launch.id, newly_created: true },
      });
      expect(flagged).toMatchObject({
        type: GatewayDispatchEvents.MessageUpdate,
        data: { id: posted.id, edited_timestamp: null, thread: { id: posted.id } },
      });
      expect(webhooksUpdate).toMatchObject({
        type: GatewayDispatchEvents.WebhooksUpdate,
        data: { channel_id: channels.ideas.id },
      });
      expect(postCreate).toMatchObject({
        type: GatewayDispatchEvents.ThreadCreate,
        data: { parent_id: channels.ideas.id, name: "Idea", newly_created: true },
      });
      expect(starter).toMatchObject({
        type: GatewayDispatchEvents.MessageCreate,
        data: { webhook_id: webhook.id, application_id: DISCORD_EMULATOR_CONNECT_APP.clientId },
      });
      expect(starter.data).toMatchObject({ id: Reflect.get(Object(postCreate.data), "id") });
      expect(starter.data).not.toHaveProperty("member");
      expect(update).toMatchObject({
        type: GatewayDispatchEvents.MessageUpdate,
        data: { id: posted.id, content: "Ship?" },
      });
      expect(removal).toMatchObject({
        type: GatewayDispatchEvents.MessageDelete,
        data: { id: posted.id, channel_id: channels.launch.id, guild_id: guild.id },
      });
      expect(custom).toMatchObject({ type: "GUILD_ROLE_UPDATE", sequence: removal.sequence + 1 });
    }).pipe(Effect.provide(DiscordGatewayEmulatorTestLayer)),
  );

  it.scopedLive("dispatches membership, thread, pin and lifecycle changes", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;
      const gateway = yield* DiscordGatewayEmulator;

      const rest = yield* emulatedRest;
      const { guild, people, channels } = yield* seedDiscordEmulatorGuild;
      const client = yield* identified;

      const types = (count: number) =>
        Effect.map(
          Effect.forEach(Array.range(1, count), () => client.dispatch),
          (dispatches) => Array.map(dispatches, ({ type }) => type),
        );
      const newcomer = yield* emulator.join({ guildId: guild.id, username: "margaret" });

      yield* emulator.updateMember({ guildId: guild.id, userId: newcomer.id, nick: "Maggie" });
      yield* emulator.leave({ guildId: guild.id, userId: newcomer.id });

      const membership = yield* types(3);
      const { thread, message } = yield* emulator.createPost({
        as: people.grace.id,
        channelId: channels.ideas.id,
        name: "An idea",
        content: "What if",
      });

      yield* emulator.react({
        as: people.linus.id,
        channelId: thread.id,
        messageId: message.id,
        emoji: "👍",
      });
      yield* emulator.unreact({
        as: people.linus.id,
        channelId: thread.id,
        messageId: message.id,
        emoji: "👍",
      });
      yield* rest.put({ route: Routes.channelMessagesPin(thread.id, message.id) });
      yield* emulator.updateThread({ threadId: thread.id, name: "A better idea" });
      yield* emulator.removeMany({ channelId: thread.id, messageIds: [message.id] });
      yield* emulator.deleteChannel(thread.id);

      const post = yield* types(10);
      const second = yield* emulator.seedGuild({ name: "Second" });

      yield* emulator.installBot({ guildId: second.id });
      yield* emulator.deleteChannel(channels.news.id);
      yield* emulator.removeBot({ guildId: guild.id });
      yield* gateway.requestReconnect;

      const lifecycle = yield* types(3);
      const reconnect = yield* client.frame;

      expect(membership).toStrictEqual([
        GatewayDispatchEvents.GuildMemberAdd,
        GatewayDispatchEvents.GuildMemberUpdate,
        GatewayDispatchEvents.GuildMemberRemove,
      ]);
      expect(post).toStrictEqual([
        GatewayDispatchEvents.ThreadCreate,
        GatewayDispatchEvents.MessageCreate,
        GatewayDispatchEvents.MessageReactionAdd,
        GatewayDispatchEvents.MessageReactionRemove,
        GatewayDispatchEvents.MessageUpdate,
        GatewayDispatchEvents.ChannelPinsUpdate,
        GatewayDispatchEvents.MessageCreate,
        GatewayDispatchEvents.ThreadUpdate,
        GatewayDispatchEvents.MessageDeleteBulk,
        GatewayDispatchEvents.ThreadDelete,
      ]);
      expect(lifecycle).toStrictEqual([
        GatewayDispatchEvents.GuildCreate,
        GatewayDispatchEvents.ChannelDelete,
        GatewayDispatchEvents.GuildDelete,
      ]);
      expect(reconnect.op).toBe(GatewayOpcodes.Reconnect);
    }).pipe(Effect.provide(DiscordGatewayEmulatorTestLayer)),
  );

  it.scopedLive("replays missed dispatches on resume after a resumable close", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;
      const gateway = yield* DiscordGatewayEmulator;

      const { people, channels } = yield* seedDiscordEmulatorGuild;
      const first = yield* identified;

      yield* gateway.close(RESUMABLE_CLOSE);

      const code = yield* first.closed;

      yield* emulator.post({ as: people.grace.id, channelId: channels.launch.id, content: "one" });
      yield* emulator.post({ as: people.grace.id, channelId: channels.launch.id, content: "two" });

      const second = yield* connect;

      yield* second.frame;
      yield* second.send(GatewayOpcodes.Resume, {
        token: DISCORD_EMULATOR_CONNECT_APP.botToken,
        session_id: first.ready.session_id,
        seq: first.guild.sequence,
      });

      const replayed = [yield* second.dispatch, yield* second.dispatch];
      const resumed = yield* second.dispatch;

      yield* emulator.post({
        as: people.grace.id,
        channelId: channels.launch.id,
        content: "three",
      });

      const live = yield* second.dispatch;

      expect(code).toBe(RESUMABLE_CLOSE);
      expect(replayed).toMatchObject([
        { type: GatewayDispatchEvents.MessageCreate, sequence: 3, data: { content: "one" } },
        { type: GatewayDispatchEvents.MessageCreate, sequence: 4, data: { content: "two" } },
      ]);
      expect(resumed).toMatchObject({ type: GatewayDispatchEvents.Resumed, sequence: 5 });
      expect(live).toMatchObject({ sequence: 6, data: { content: "three" } });
    }).pipe(Effect.provide(DiscordGatewayEmulatorTestLayer)),
  );

  it.scopedLive("invalidates a session closed normally or declared gone", () =>
    Effect.gen(function* () {
      const gateway = yield* DiscordGatewayEmulator;

      yield* seedDiscordEmulatorGuild;

      const first = yield* identified;

      yield* first.close(NORMAL_CLOSE);
      yield* gateway.until(({ sessions }) => Array.isEmptyReadonlyArray(sessions));

      const second = yield* connect;

      yield* second.frame;
      yield* second.send(GatewayOpcodes.Resume, {
        token: DISCORD_EMULATOR_CONNECT_APP.botToken,
        session_id: first.ready.session_id,
        seq: first.guild.sequence,
      });

      const refused = yield* second.frame;

      yield* second.identify();

      const ready = yield* second.dispatch;

      yield* second.dispatch;
      yield* gateway.invalidateSessions;

      const gone = yield* second.frame;

      expect(refused).toMatchObject({ op: GatewayOpcodes.InvalidSession, d: false });
      expect(ready).toMatchObject({ type: GatewayDispatchEvents.Ready, sequence: 1 });
      expect(gone).toMatchObject({ op: GatewayOpcodes.InvalidSession, d: false });
      expect((yield* gateway.state).sessions).toStrictEqual([]);
    }).pipe(Effect.provide(DiscordGatewayEmulatorTestLayer)),
  );

  it.scopedLive("closes fatally on a bad token, a rejected identify and an unknown opcode", () =>
    Effect.gen(function* () {
      const gateway = yield* DiscordGatewayEmulator;

      const forged = yield* connect;

      yield* forged.frame;
      yield* forged.identify(CONNECT_GATEWAY_INTENTS, "forged");

      const unauthenticated = yield* forged.closed;

      yield* gateway.rejectNextIdentify(GatewayCloseCodes.DisallowedIntents);

      const rejected = yield* connect;

      yield* rejected.frame;
      yield* rejected.identify();

      const disallowed = yield* rejected.closed;
      const confused = yield* connect;

      yield* confused.frame;
      yield* confused.send(99, null);

      const unknown = yield* confused.closed;
      const early = yield* connect;

      yield* early.frame;
      yield* early.send(GatewayOpcodes.RequestGuildMembers, { guild_id: "1" });

      const notAuthenticated = yield* early.closed;

      expect(unauthenticated).toBe(GatewayCloseCodes.AuthenticationFailed);
      expect(disallowed).toBe(GatewayCloseCodes.DisallowedIntents);
      expect(unknown).toBe(GatewayCloseCodes.UnknownOpcode);
      expect(notAuthenticated).toBe(GatewayCloseCodes.NotAuthenticated);
    }).pipe(Effect.provide(DiscordGatewayEmulatorTestLayer)),
  );

  it.scopedLive("chunks a large member list by the thousand", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;

      const { guild } = yield* seedDiscordEmulatorGuild;

      yield* Effect.forEach(Array.range(1, LARGE_GUILD_MEMBERS), (index) =>
        emulator.seedMember({ guildId: guild.id, username: `member-${index}` }),
      );

      const client = yield* identified;

      yield* client.send(GatewayOpcodes.RequestGuildMembers, {
        guild_id: guild.id,
        query: "",
        limit: 0,
        nonce: "roster-1",
      });

      const chunks = yield* Effect.forEach(Array.range(1, 3), () =>
        Effect.flatMap(client.dispatch, ({ type, data }) =>
          Effect.map(Schema.decodeUnknown(Chunk)(data), (chunk) => ({ type, ...chunk })),
        ),
      );

      yield* client.send(GatewayOpcodes.RequestGuildMembers, {
        guild_id: guild.id,
        user_ids: [DISCORD_EMULATOR_CONNECT_APP.clientId, "404"],
      });

      const picked = yield* client.dispatch;

      expect(Array.map(chunks, ({ type }) => type)).toStrictEqual(
        Array.replicate(GatewayDispatchEvents.GuildMembersChunk, 3),
      );
      expect(Array.map(chunks, ({ members }) => members.length)).toStrictEqual([
        1000,
        1000,
        LARGE_GUILD_MEMBERS + 4 - 2000,
      ]);
      expect(Array.map(chunks, ({ chunk_index: index }) => index)).toStrictEqual([0, 1, 2]);
      expect(Array.map(chunks, ({ chunk_count: count }) => count)).toStrictEqual([3, 3, 3]);
      expect(picked).toMatchObject({
        data: {
          members: [{ user: { id: DISCORD_EMULATOR_CONNECT_APP.clientId } }],
          not_found: ["404"],
          chunk_count: 1,
        },
      });
    }).pipe(Effect.provide(DiscordGatewayEmulatorTestLayer)),
  );

  it.scopedLive("only sends what the identified intents allow", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;
      const gateway = yield* DiscordGatewayEmulator;

      const { people, channels } = yield* seedDiscordEmulatorGuild;
      const client = yield* connect;

      yield* client.frame;
      yield* client.identify(GatewayIntentBits.Guilds + GatewayIntentBits.GuildMessages);
      yield* client.dispatch;
      yield* client.dispatch;
      yield* gateway.setHeartbeatAcks(false);
      yield* client.send(GatewayOpcodes.Heartbeat, null);

      const posted = yield* emulator.post({
        as: people.grace.id,
        channelId: channels.launch.id,
        content: "Can we ship?",
      });

      yield* emulator.react({
        as: people.linus.id,
        channelId: channels.launch.id,
        messageId: posted.id,
        emoji: "👍",
      });
      yield* emulator.remove({ channelId: channels.launch.id, messageId: posted.id });

      const create = yield* client.dispatch;
      const removal = yield* client.dispatch;

      expect(create).toMatchObject({
        type: GatewayDispatchEvents.MessageCreate,
        sequence: 3,
        data: { id: posted.id, content: "" },
      });
      expect(removal).toMatchObject({ type: GatewayDispatchEvents.MessageDelete, sequence: 4 });
    }).pipe(Effect.provide(DiscordGatewayEmulatorTestLayer)),
  );
});
