import { snowflakeToMs } from "@reintersect/discord-export";
import { DiscordRequestError } from "@reintersect/effect/errors";
import { Discord } from "@reintersect/effect/services";
import { Array, Chunk, ConfigProvider, Effect, Exit, Layer, Option, Order, Stream } from "effect";
import { afterAll, describe, expect, it } from "vitest";
import {
  FAKE_DISCORD_CHANNELS,
  FAKE_DISCORD_GUILD_ICON,
  FAKE_DISCORD_GUILD_NAME,
  FAKE_DISCORD_INSTALLER,
  FAKE_DISCORD_MEMBERS,
} from "./guild";
import { FAKE_DISCORD_INSTALL_OVERRIDES, startFakeDiscord } from "./server";

const REDIRECT_URI = "http://127.0.0.1:9/chat-import/discord/install/callback";

const BOT_TOKEN = "e2e-discord-bot-token";

const WINDOW_MS = 30 * 86_400_000;

const NEWEST_FIRST = Order.reverse(Order.mapInput(Order.bigint, BigInt));

const { general, engineering, help, leads, bookClub } = FAKE_DISCORD_CHANNELS;

const fakeDiscord = startFakeDiscord(0);

afterAll(async () => {
  await (await fakeDiscord).close();
});

const origin = async () => `http://127.0.0.1:${(await fakeDiscord).port}`;

const runExit = async <A, E>(effect: Effect.Effect<A, E, Discord>) => {
  const base = await origin();
  const config = ConfigProvider.fromMap(
    new Map([
      ["DISCORD_API_BASE_URL", `${base}/api`],
      ["DISCORD_CDN_BASE_URL", `${base}/cdn`],
      ["DISCORD_IMPORT_CLIENT_ID", "e2e-discord-client"],
      ["DISCORD_IMPORT_CLIENT_SECRET", "e2e-discord-secret"],
      ["DISCORD_IMPORT_BOT_TOKEN", BOT_TOKEN],
    ]),
  );

  return Effect.runPromiseExit(
    effect.pipe(
      Effect.provide(Discord.Default.pipe(Layer.provide(Layer.setConfigProvider(config)))),
    ),
  );
};

const run = async <A, E>(effect: Effect.Effect<A, E, Discord>) => {
  const exit = await runExit(effect);

  if (Exit.isFailure(exit)) throw new Error(`Discord call failed: ${exit.cause.toString()}`);

  return exit.value;
};

const collect = <A, E>(stream: Stream.Stream<A, E, Discord>) =>
  run(Stream.runCollect(stream).pipe(Effect.map(Chunk.toReadonlyArray)));

const authorize = async (overrides: Record<string, string>) => {
  const installUrl = new URL(
    await run(
      Effect.flatMap(Discord, (discord) =>
        discord.installUrl({ state: "state-1", redirectUri: REDIRECT_URI }),
      ),
    ),
  );
  const query = new URLSearchParams([...installUrl.searchParams, ...Object.entries(overrides)]);

  const response = await fetch(`${installUrl.origin}${installUrl.pathname}?${query}`, {
    redirect: "manual",
  });

  expect(response.status).toBe(302);

  return new URL(response.headers.get("location") ?? "");
};

const installedGuild = async () => {
  const callback = await authorize({});
  const install = await run(
    Effect.flatMap(Discord, (discord) =>
      discord.exchangeInstallCode({
        code: callback.searchParams.get("code") ?? "",
        redirectUri: REDIRECT_URI,
      }),
    ),
  );

  return { callback, install };
};

const botGet = async (path: string) => {
  const response = await fetch(`${await origin()}/api/v10${path}`, {
    headers: { authorization: `Bot ${BOT_TOKEN}` },
  });

  return { status: response.status, body: await response.json() };
};

describe("fake Discord", () => {
  it("installs with Administrator and exchanges the code for the server and its installer", async () => {
    const { callback, install } = await installedGuild();

    expect(`${callback.origin}${callback.pathname}`).toBe(REDIRECT_URI);
    expect(callback.searchParams.get("state")).toBe("state-1");
    expect(callback.searchParams.get("permissions")).toBe("8");
    expect(install.guild.id).toBe(callback.searchParams.get("guild_id"));
    expect(install.guild.name).toBe(FAKE_DISCORD_GUILD_NAME);
    expect(install.guild.icon).toEqual(Option.some(FAKE_DISCORD_GUILD_ICON));
    expect(install.installerUserId).toBe(FAKE_DISCORD_INSTALLER.id);
    expect((await installedGuild()).install.guild.id).not.toBe(install.guild.id);
  });

  it("keeps a reconnect on its server and simulates a missing permission or a denial", async () => {
    const reconnect = await authorize({ guild_id: "1234567890123456789" });
    const unchecked = await authorize({ [FAKE_DISCORD_INSTALL_OVERRIDES.permissions]: "0" });
    const denied = await authorize({ [FAKE_DISCORD_INSTALL_OVERRIDES.error]: "access_denied" });

    expect(reconnect.searchParams.get("guild_id")).toBe("1234567890123456789");
    expect(unchecked.searchParams.get("permissions")).toBe("0");
    expect(denied.searchParams.get("error")).toBe("access_denied");
    expect(denied.searchParams.has("code")).toBe(false);
  });

  it("reads the server, channels, threads and members through the Discord client", async () => {
    const guildId = (await installedGuild()).install.guild.id;
    const read = await run(
      Effect.gen(function* () {
        const discord = yield* Discord;

        return yield* Effect.all({
          guild: discord.guild(guildId),
          channels: discord.guildChannels(guildId),
          active: discord.activeThreads(guildId),
        });
      }),
    );
    const archivedPosts = await collect(
      Stream.unwrap(
        Effect.map(Discord, (discord) =>
          discord.archivedThreads({ channelId: help, visibility: "public" }),
        ),
      ),
    );
    const privateThreads = await collect(
      Stream.unwrap(
        Effect.map(Discord, (discord) =>
          discord.archivedThreads({ channelId: engineering, visibility: "private" }),
        ),
      ),
    );
    const members = await collect(
      Stream.unwrap(Effect.map(Discord, (discord) => discord.members(guildId))),
    );
    const names = (threads: ReadonlyArray<{ readonly name: Option.Option<string> }>) =>
      Array.getSomes(Array.map(threads, ({ name }) => name));
    const channel = (id: string) => Array.findFirst(read.channels, (found) => found.id === id);

    expect(read.guild.systemChannelId).toEqual(Option.some(general));
    expect(read.guild.approximateMemberCount).toEqual(Option.some(FAKE_DISCORD_MEMBERS.length));
    expect(Array.map(read.guild.roles, ({ id }) => id)).toContain(guildId);
    expect(Option.map(channel(help), ({ type }) => type)).toEqual(Option.some(15));
    expect(Option.map(channel(leads), ({ permissionOverwrites }) => permissionOverwrites)).toEqual(
      Option.some([
        { id: guildId, type: 0, allow: "0", deny: "1024" },
        { id: "1046811009574916200", type: 0, allow: "1024", deny: "0" },
      ]),
    );
    expect(names(read.active)).toEqual(["Release plan", "Cannot log in"]);
    expect(names(archivedPosts)).toEqual(["Dark mode please", "Export to CSV"]);
    expect(names(privateThreads)).toEqual(["Hiring"]);
    expect(members).toHaveLength(FAKE_DISCORD_MEMBERS.length);
  });

  it("pages channel history newest first inside the window", async () => {
    const nowMs = Date.now();
    const messages = (channelId: string) =>
      collect(Stream.unwrap(Effect.map(Discord, (discord) => discord.messages({ channelId }))));
    const generalIds = Array.map(await messages(general), ({ id }) => id);
    const engineeringMessages = await messages(engineering);
    const releasePlan = Array.findFirst(engineeringMessages, ({ thread }) => Option.isSome(thread));
    const threadMessages = await messages(
      Option.getOrThrow(Option.map(releasePlan, ({ id }) => id)),
    );
    const reply = Array.findFirst(engineeringMessages, ({ type }) => type === 19);
    const attachment = Array.findFirst(engineeringMessages, ({ attachments }) =>
      Array.isNonEmptyReadonlyArray(attachments),
    );

    expect(generalIds).toHaveLength(140);
    expect(generalIds).toEqual(Array.sort(generalIds, NEWEST_FIRST));
    expect(Array.every(generalIds, (id) => nowMs - snowflakeToMs(id) < WINDOW_MS)).toBe(true);
    expect(
      Array.every(await messages(bookClub), ({ id }) => nowMs - snowflakeToMs(id) > WINDOW_MS),
    ).toBe(true);
    expect(Array.map(threadMessages, ({ type }) => type)).toEqual([0, 0, 21]);
    expect(Option.flatMap(reply, ({ messageReference }) => messageReference)).not.toEqual(
      Option.none(),
    );
    expect(Option.isSome(attachment)).toBe(true);
    expect(
      engineeringMessages.some(({ author, webhookId }) => author.bot && Option.isNone(webhookId)),
    ).toBe(true);
    expect(
      (await messages(FAKE_DISCORD_CHANNELS.deploys)).every(({ webhookId }) =>
        Option.isSome(webhookId),
      ),
    ).toBe(true);
  });

  it("pages archived threads and members with cursors and rejects unknown or unsigned requests", async () => {
    const first = await botGet(`/channels/${help}/threads/archived/public?limit=1`);
    const second = await botGet(
      `/channels/${help}/threads/archived/public?limit=1&before=${encodeURIComponent(first.body.threads[0].thread_metadata.archive_timestamp)}`,
    );
    const firstMembers = await botGet("/guilds/1234567890123456789/members?limit=2");
    const nextMembers = await botGet(
      `/guilds/1234567890123456789/members?limit=2&after=${firstMembers.body[1].user.id}`,
    );

    expect([first.body.has_more, second.body.has_more]).toEqual([true, false]);
    expect(second.body.threads[0].name).toBe("Export to CSV");
    expect(firstMembers.body).toHaveLength(2);
    expect(nextMembers.body[0].user.id).not.toBe(firstMembers.body[1].user.id);
    expect((await botGet(`/channels/${general}/messages/1`)).body.code).toBe(10_008);
    expect((await fetch(`${await origin()}/api/v10/guilds/1`)).status).toBe(401);
  });

  it("records announcements, leaves the server once and serves CDN images", async () => {
    const guildId = (await installedGuild()).install.guild.id;
    const created = await run(
      Effect.flatMap(Discord, (discord) =>
        discord.createMessage({
          channelId: general,
          content: "We moved to Reintersect",
          components: [{ label: "Join on Reintersect", url: "https://example.com/join" }],
        }),
      ),
    );
    const posts = await (await fetch(`${await origin()}/__e2e/discord/posts`)).json();
    const leave = Effect.flatMap(Discord, (discord) => discord.leaveGuild(guildId));

    await run(leave);

    const afterLeave = await runExit(Effect.flatMap(Discord, (discord) => discord.guild(guildId)));
    const leaveAgain = await runExit(leave);
    const left = await (await fetch(`${await origin()}/__e2e/discord/left`)).json();
    const icon = await fetch(
      `${await origin()}/cdn/icons/${guildId}/${FAKE_DISCORD_GUILD_ICON}.png`,
    );

    expect(created.channelId).toBe(general);
    expect(posts).toContainEqual({
      channelId: general,
      content: "We moved to Reintersect",
      buttons: [{ label: "Join on Reintersect", url: "https://example.com/join" }],
    });
    expect(afterLeave).toEqual(
      Exit.fail(
        new DiscordRequestError({
          operation: "guild",
          reason: "forbidden",
          status: 403,
          code: 50_001,
        }),
      ),
    );
    expect(leaveAgain).toEqual(
      Exit.fail(
        new DiscordRequestError({
          operation: "leaveGuild",
          reason: "notFound",
          status: 404,
          code: 10_004,
        }),
      ),
    );
    expect(left).toContain(guildId);
    expect(icon.headers.get("content-type")).toBe("image/png");
  });
});
