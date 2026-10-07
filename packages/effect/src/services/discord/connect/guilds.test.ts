import { describe, expect, it } from "@effect/vitest";
import { Array, Chunk, Effect, Fiber, Option, Stream, TestClock } from "effect";
import { DiscordRequestError } from "#errors/discord";
import { classifyDiscordDeliveryFailure } from "./classify";
import { DiscordConnect } from "./service";
import {
  CONNECT_API,
  CONNECT_CONFIG,
  json,
  noContent,
  reply,
  sentCalls,
  stubDiscord,
  withDiscordConnect,
} from "./testing";

const wireMember = (id: string, roles: ReadonlyArray<string>) => ({
  user: { id, username: `user-${id}`, global_name: null, avatar: null },
  nick: null,
  roles,
  joined_at: "2026-01-01T00:00:00.000000+00:00",
});

const wireGateway = {
  url: "wss://gateway.discord.gg",
  shards: 1,
  session_start_limit: { total: 1000, remaining: 998, reset_after: 14_400_000, max_concurrency: 1 },
};

describe("DiscordConnect guild reads", () => {
  it.effect("reads the guild, its channels and roles with the Connect bot token", () => {
    const stub = stubDiscord([
      json({ id: "G1", name: "Acme", icon: null, owner_id: "U9", approximate_member_count: 12 }),
      json([
        {
          id: "C1",
          type: 0,
          name: "general",
          position: 1,
          permission_overwrites: [{ id: "G1", type: 0, allow: "0", deny: "1024" }],
        },
        {
          id: "C2",
          type: 15,
          name: "help",
          flags: 16,
          available_tags: [{ id: "T1", name: "bug", moderated: false }],
        },
      ]),
      json([
        { id: "G1", name: "@everyone", permissions: "1024", position: 0, managed: false },
        { id: "R1", name: "Reintersect", permissions: "536870912", position: 2, managed: true },
      ]),
    ]);

    return Effect.gen(function* () {
      const discord = yield* DiscordConnect;

      const guild = yield* discord.guild("G1");
      const channels = yield* discord.guildChannels("G1");
      const roles = yield* discord.guildRoles("G1");

      expect(guild).toMatchObject({
        id: "G1",
        name: "Acme",
        ownerId: Option.some("U9"),
        approximateMemberCount: Option.some(12),
      });
      expect(channels.map(({ id, type }) => ({ id, type }))).toEqual([
        { id: "C1", type: 0 },
        { id: "C2", type: 15 },
      ]);
      expect(channels[0]?.permissionOverwrites).toEqual([
        { id: "G1", type: 0, allow: "0", deny: "1024" },
      ]);
      expect(channels[1]?.availableTags.map(({ id }) => id)).toEqual(["T1"]);
      expect(roles).toEqual([
        { id: "G1", name: "@everyone", permissions: "1024", position: 0, managed: false },
        { id: "R1", name: "Reintersect", permissions: "536870912", position: 2, managed: true },
      ]);
      expect(sentCalls(stub.sent)).toEqual([
        `GET ${CONNECT_API}/guilds/G1?with_counts=true`,
        `GET ${CONNECT_API}/guilds/G1/channels`,
        `GET ${CONNECT_API}/guilds/G1/roles`,
      ]);
      expect(stub.sent.map(({ headers }) => headers)).toEqual([
        expect.objectContaining({ Authorization: "Bot connect-bot-token" }),
        expect.objectContaining({ Authorization: "Bot connect-bot-token" }),
        expect.objectContaining({ Authorization: "Bot connect-bot-token" }),
      ]);
    }).pipe(withDiscordConnect(stub));
  });

  it.effect("reads a member, and the bot as a member through its own user id", () => {
    const stub = stubDiscord([
      json(wireMember("U1", ["R2"])),
      json({ id: "B1", username: "Reintersect", global_name: null, avatar: "bot-avatar" }),
      json(wireMember("B1", ["R1"])),
    ]);

    return Effect.gen(function* () {
      const discord = yield* DiscordConnect;

      const member = yield* discord.guildMember("G1", "U1");
      const bot = yield* discord.currentMember("G1");

      expect(member).toMatchObject({ user: { id: "U1" }, roles: ["R2"], nick: Option.none() });
      expect(bot).toMatchObject({ user: { id: "B1" }, roles: ["R1"] });
      expect(sentCalls(stub.sent)).toEqual([
        `GET ${CONNECT_API}/guilds/G1/members/U1`,
        `GET ${CONNECT_API}/users/@me`,
        `GET ${CONNECT_API}/guilds/G1/members/B1`,
      ]);
    }).pipe(withDiscordConnect(stub));
  });

  it.effect("pages the members of a guild a thousand at a time until a short page", () => {
    const fullPage = Array.makeBy(1000, (index) => wireMember(`${index + 1}`, []));
    const stub = stubDiscord([json(fullPage), json([wireMember("1001", ["R2"])])]);

    return Effect.gen(function* () {
      const discord = yield* DiscordConnect;

      const members = yield* Stream.runCollect(discord.guildMembers("G1"));

      expect(Chunk.size(members)).toBe(1001);
      expect(Chunk.last(members)).toEqual(
        Option.some(expect.objectContaining({ user: expect.objectContaining({ id: "1001" }) })),
      );
      expect(sentCalls(stub.sent)).toEqual([
        `GET ${CONNECT_API}/guilds/G1/members?limit=1000`,
        `GET ${CONNECT_API}/guilds/G1/members?limit=1000&after=1000`,
      ]);
    }).pipe(withDiscordConnect(stub));
  });

  it.effect("asks for one more page after a full last page of members", () => {
    const fullPage = Array.makeBy(1000, (index) => wireMember(`${index + 1}`, []));
    const stub = stubDiscord([json(fullPage), json([])]);

    return Effect.gen(function* () {
      const discord = yield* DiscordConnect;

      const members = yield* Stream.runCollect(discord.guildMembers("G1"));

      expect(Chunk.size(members)).toBe(1000);
      expect(sentCalls(stub.sent)).toEqual([
        `GET ${CONNECT_API}/guilds/G1/members?limit=1000`,
        `GET ${CONNECT_API}/guilds/G1/members?limit=1000&after=1000`,
      ]);
    }).pipe(withDiscordConnect(stub));
  });

  it.effect("lists the active threads of a guild", () => {
    const stub = stubDiscord([
      json({
        threads: [
          {
            id: "T1",
            type: 11,
            parent_id: "C1",
            name: "Follow-up",
            thread_metadata: { archived: false, locked: false },
          },
        ],
        members: [],
      }),
    ]);

    return Effect.gen(function* () {
      const discord = yield* DiscordConnect;

      const threads = yield* discord.guildActiveThreads("G1");

      expect(threads).toMatchObject([
        { id: "T1", type: 11, parentId: Option.some("C1"), name: Option.some("Follow-up") },
      ]);
      expect(sentCalls(stub.sent)).toEqual([`GET ${CONNECT_API}/guilds/G1/threads/active`]);
    }).pipe(withDiscordConnect(stub));
  });

  it.effect("reads the gateway and retries an unavailable read", () => {
    const stub = stubDiscord([() => reply(502), json(wireGateway)]);

    return Effect.gen(function* () {
      const discord = yield* DiscordConnect;

      const fiber = yield* Effect.fork(discord.gatewayBot);
      yield* TestClock.adjust("1 minute");
      const gateway = yield* Fiber.join(fiber);

      expect(gateway).toEqual({
        url: "wss://gateway.discord.gg",
        shards: 1,
        sessionStartLimit: {
          total: 1000,
          remaining: 998,
          resetAfter: 14_400_000,
          maxConcurrency: 1,
        },
      });
      expect(sentCalls(stub.sent)).toEqual([
        `GET ${CONNECT_API}/gateway/bot`,
        `GET ${CONNECT_API}/gateway/bot`,
      ]);
    }).pipe(withDiscordConnect(stub));
  });

  it.effect("points the gateway at the configured override", () => {
    const stub = stubDiscord([json(wireGateway)]);

    return Effect.gen(function* () {
      const discord = yield* DiscordConnect;

      const gateway = yield* discord.gatewayBot;

      expect(gateway.url).toBe("ws://127.0.0.1:4011");
      expect(gateway.sessionStartLimit.remaining).toBe(998);
      expect(stub.sent[0]?.url).toBe("http://127.0.0.1:4010/api/v10/gateway/bot");
    }).pipe(
      withDiscordConnect(stub, [
        ...CONNECT_CONFIG,
        ["DISCORD_API_BASE_URL", "http://127.0.0.1:4010/api"],
        ["DISCORD_GATEWAY_URL", "ws://127.0.0.1:4011/"],
      ]),
    );
  });

  it.effect("leaves a guild once and reports a missing guild without retrying", () => {
    const stub = stubDiscord([
      noContent,
      () => reply(404, { message: "Unknown Guild", code: 10_004 }),
    ]);

    return Effect.gen(function* () {
      const discord = yield* DiscordConnect;

      yield* discord.leaveGuild("G1");
      const missing = yield* discord.leaveGuild("G2").pipe(Effect.flip);

      expect(missing).toStrictEqual(
        new DiscordRequestError({
          operation: "leaveGuild",
          reason: "notFound",
          status: 404,
          code: 10_004,
        }),
      );
      expect(sentCalls(stub.sent)).toEqual([
        `DELETE ${CONNECT_API}/users/@me/guilds/G1`,
        `DELETE ${CONNECT_API}/users/@me/guilds/G2`,
      ]);
    }).pipe(withDiscordConnect(stub));
  });

  it.effect("carries how long a rejected rate limit lasts", () => {
    const stub = stubDiscord([
      () =>
        reply(
          429,
          { message: "You are being rate limited.", retry_after: 120, global: false },
          { "retry-after": "120" },
        ),
    ]);

    return Effect.gen(function* () {
      const discord = yield* DiscordConnect;

      const error = yield* discord.leaveGuild("G1").pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "DiscordRequestError",
        operation: "leaveGuild",
        reason: "rateLimited",
        status: 429,
        code: null,
      });
      expect(classifyDiscordDeliveryFailure(error)).toEqual({
        kind: "rateLimited",
        retryAfterMs: expect.closeTo(120_000, -3),
      });
      expect(stub.sent).toHaveLength(1);
    }).pipe(withDiscordConnect(stub));
  });
});
