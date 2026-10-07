import type { FakeDiscordConnectGuild } from "./types";
import { HttpServerRequest } from "@effect/platform";
import {
  CONNECT_BOT_PERMISSIONS,
  CONNECT_GATEWAY_INTENTS,
  computeChannelPermissions,
  DiscordApi,
  DiscordConnect,
  type DiscordGatewayDispatch,
  DiscordInteractionVerifier,
  hasPermissions,
} from "@reintersect/effect/services";
import { DiscordGatewayConnector } from "@reintersect/effect/services/discordGateway";
import { DISCORD_EMULATOR_CONNECT_APP } from "@reintersect/effect/test/discordEmulator";
import {
  Array,
  ConfigProvider,
  Effect,
  Exit,
  Layer,
  Option,
  Predicate,
  Queue,
  Redacted,
  Stream,
} from "effect";
import { afterAll, describe, expect, it } from "vitest";
import {
  createFakeDiscordGuild,
  FAKE_DISCORD_CONNECT_APP_ID,
  FAKE_DISCORD_CONNECT_BOT_TOKEN,
  FAKE_DISCORD_CONNECT_CLIENT_SECRET,
  FAKE_DISCORD_USER_COOKIE,
  fakeDiscordGatewayUrl,
  postAsDiscordUser,
  readDiscordGateway,
  readDiscordMessages,
  redeliverDiscordDispatch,
} from "./connectClient";
import {
  E2E_DISCORD_CONNECT_PUBLIC_KEY,
  signDiscordInteraction,
  signingPublicKeyHex,
} from "./connectKeys";
import { startFakeDiscord } from "./server";

const REDIRECT_URI = "http://127.0.0.1:9/connect/discord/oauth/callback";

const { PermissionFlagsBits, GatewayDispatchEvents } = DiscordApi;

const fakeDiscord = startFakeDiscord(0);

const origin = async () => `http://127.0.0.1:${(await fakeDiscord).port}`;

const apiBaseUrl = async () => {
  const base = `${await origin()}/api`;

  process.env.DISCORD_API_BASE_URL = base;

  return base;
};

afterAll(async () => {
  await (await fakeDiscord).close();
});

const connectLayer = async () => {
  const base = await apiBaseUrl();
  const config = ConfigProvider.fromMap(
    new Map([
      ["DISCORD_API_BASE_URL", base],
      ["DISCORD_CDN_BASE_URL", `${await origin()}/cdn`],
      ["DISCORD_CONNECT_CLIENT_ID", FAKE_DISCORD_CONNECT_APP_ID],
      ["DISCORD_CONNECT_CLIENT_SECRET", FAKE_DISCORD_CONNECT_CLIENT_SECRET],
      ["DISCORD_CONNECT_BOT_TOKEN", FAKE_DISCORD_CONNECT_BOT_TOKEN],
      ["DISCORD_CONNECT_PUBLIC_KEY", E2E_DISCORD_CONNECT_PUBLIC_KEY],
      ["DISCORD_GATEWAY_URL", fakeDiscordGatewayUrl(base)],
    ]),
  );

  return Layer.mergeAll(
    DiscordConnect.Default,
    DiscordGatewayConnector.Default,
    DiscordInteractionVerifier.Default,
  ).pipe(Layer.provide(Layer.setConfigProvider(config)));
};

type ConnectServices = DiscordConnect | DiscordGatewayConnector | DiscordInteractionVerifier;

const run = async <A, E>(effect: Effect.Effect<A, E, ConnectServices>) => {
  const exit = await Effect.runPromiseExit(Effect.provide(effect, await connectLayer()));

  if (Exit.isFailure(exit))
    throw new Error(`Discord Connect call failed: ${exit.cause.toString()}`);

  return exit.value;
};

const authorize = async (authorizeUrl: string, headers: Record<string, string> = {}) => {
  const response = await fetch(authorizeUrl, { redirect: "manual", headers });

  expect(response.status).toBe(302);

  return new URL(response.headers.get("location") ?? "");
};

const installInto = async (guild: FakeDiscordConnectGuild) => {
  const installUrl = new URL(
    await run(
      Effect.flatMap(DiscordConnect, (discord) =>
        discord.installUrl({
          state: "install-state",
          redirectUri: REDIRECT_URI,
          permissions: CONNECT_BOT_PERMISSIONS,
        }),
      ),
    ),
  );

  installUrl.searchParams.set("guild_id", guild.id);

  const callback = await authorize(installUrl.toString());
  const install = await run(
    Effect.flatMap(DiscordConnect, (discord) =>
      discord.exchangeInstallCode({
        code: callback.searchParams.get("code") ?? "",
        redirectUri: REDIRECT_URI,
      }),
    ),
  );

  return { callback, install };
};

const botPermissionsIn = (guild: FakeDiscordConnectGuild, channelId: string) =>
  run(
    Effect.gen(function* () {
      const discord = yield* DiscordConnect;

      const roles = yield* discord.guildRoles(guild.id);
      const bot = yield* discord.currentMember(guild.id);
      const channels = yield* discord.guildChannels(guild.id);
      const channel = Array.findFirst(channels, ({ id }) => id === channelId);

      return computeChannelPermissions({
        guildId: guild.id,
        ownerId: Option.none(),
        roles,
        member: { userId: bot.user.id, roleIds: bot.roles },
        overwrites: Option.match(channel, {
          onNone: () => [],
          onSome: ({ permissionOverwrites }) => permissionOverwrites,
        }),
      });
    }),
  );

describe("fake Discord Connect", () => {
  it("uses the emulator's Connect app and the e2e interaction key", () => {
    expect(FAKE_DISCORD_CONNECT_APP_ID).toBe(DISCORD_EMULATOR_CONNECT_APP.clientId);
    expect(FAKE_DISCORD_CONNECT_CLIENT_SECRET).toBe(DISCORD_EMULATOR_CONNECT_APP.clientSecret);
    expect(FAKE_DISCORD_CONNECT_BOT_TOKEN).toBe(DISCORD_EMULATOR_CONNECT_APP.botToken);
    expect(signingPublicKeyHex()).toBe(E2E_DISCORD_CONNECT_PUBLIC_KEY);
  });

  it("installs the bot into the requested server and hands back the installer", async () => {
    await apiBaseUrl();

    const guild = await createFakeDiscordGuild(`Install ${Date.now()}`);
    const { callback, install } = await installInto(guild);

    expect(`${callback.origin}${callback.pathname}`).toBe(REDIRECT_URI);
    expect(callback.searchParams.get("state")).toBe("install-state");
    expect(callback.searchParams.get("guild_id")).toBe(guild.id);
    expect(install.guild.id).toBe(guild.id);
    expect(install.guild.name).toBe(guild.name);
    expect(install.installer.id).toBe(guild.people.ada.id);
  });

  it("gives the bot Connect permissions everywhere except the locked and hidden channels", async () => {
    await apiBaseUrl();

    const guild = await createFakeDiscordGuild(`Permissions ${Date.now()}`);

    await installInto(guild);

    const general = await botPermissionsIn(guild, guild.channels.general);
    const staff = await botPermissionsIn(guild, guild.channels.staff);
    const locked = await botPermissionsIn(guild, guild.channels.locked);
    const hidden = await botPermissionsIn(guild, guild.channels.hidden);

    expect(hasPermissions(general, CONNECT_BOT_PERMISSIONS)).toBe(true);
    expect(hasPermissions(staff, CONNECT_BOT_PERMISSIONS)).toBe(true);
    expect(hasPermissions(locked, PermissionFlagsBits.ViewChannel)).toBe(true);
    expect(hasPermissions(locked, PermissionFlagsBits.ManageWebhooks)).toBe(false);
    expect(hasPermissions(hidden, PermissionFlagsBits.ViewChannel)).toBe(false);
  });

  it("signs in whoever the browser cookie names", async () => {
    await apiBaseUrl();

    const guild = await createFakeDiscordGuild(`Identify ${Date.now()}`);
    const identifyUrl = await run(
      Effect.flatMap(DiscordConnect, (discord) =>
        discord.identifyUrl({ state: "identify-state", redirectUri: REDIRECT_URI }),
      ),
    );
    const callback = await authorize(identifyUrl, {
      cookie: `${FAKE_DISCORD_USER_COOKIE}=${guild.people.grace.id}`,
    });
    const denied = await authorize(identifyUrl);
    const identity = await run(
      Effect.flatMap(DiscordConnect, (discord) =>
        discord.exchangeIdentifyCode({
          code: callback.searchParams.get("code") ?? "",
          redirectUri: REDIRECT_URI,
        }),
      ),
    );

    expect(identity.id).toBe(guild.people.grace.id);
    expect(identity.globalName).toEqual(Option.some("Grace Hopper"));
    expect(denied.searchParams.get("error")).toBe("access_denied");
    expect(denied.searchParams.get("state")).toBe("identify-state");
  });

  it("posts as a person through a webhook into a thread started on their message", async () => {
    await apiBaseUrl();

    const guild = await createFakeDiscordGuild(`Webhook ${Date.now()}`);

    await installInto(guild);

    const anchor = await postAsDiscordUser({
      as: guild.people.ada.id,
      channelId: guild.channels.general,
      content: "Can someone check the invoice",
    });

    await run(
      Effect.gen(function* () {
        const discord = yield* DiscordConnect;

        const webhook = yield* discord.createWebhook({
          channelId: guild.channels.general,
          name: "Reintersect Connect",
        });
        const threadId = yield* discord.startThreadFromMessage({
          channelId: guild.channels.general,
          messageId: anchor.id,
          name: "Invoice check",
          autoArchiveMinutes: 10_080,
        });

        yield* discord.executeWebhook({
          webhook,
          threadId,
          username: "Bruno St John",
          content: `-# Replying to <@${guild.people.ada.id}>\nOn it`,
          allowedMentions: { users: [guild.people.ada.id] },
        });
      }),
    );

    const posted = Array.findFirst(
      await readDiscordMessages(guild.channels.general),
      ({ webhookUsername }) => webhookUsername === "Bruno St John",
    );

    expect(Option.getOrNull(posted)).toMatchObject({
      channelId: anchor.id,
      threadParentId: guild.channels.general,
      allowedMentionUsers: [guild.people.ada.id],
    });
  });

  it("verifies interactions signed with the e2e key", async () => {
    const signed = signDiscordInteraction({
      id: "1",
      application_id: FAKE_DISCORD_CONNECT_APP_ID,
      type: 1,
      token: "interaction-token",
      version: 1,
    });
    const interaction = await run(
      Effect.flatMap(DiscordInteractionVerifier, (verifier) =>
        verifier.verify(
          HttpServerRequest.fromWeb(
            new Request("http://127.0.0.1/connect/discord/interactions", {
              method: "POST",
              headers: signed.headers,
              body: signed.body,
            }),
          ),
        ),
      ),
    );

    expect(interaction.type).toBe(1);
  });

  it("streams a person's message over the gateway and redelivers it on request", async () => {
    await apiBaseUrl();

    const guild = await createFakeDiscordGuild(`Gateway ${Date.now()}`);

    await installInto(guild);

    const received = await run(
      Effect.scoped(
        Effect.gen(function* () {
          const connector = yield* DiscordGatewayConnector;
          const dispatches = yield* Queue.unbounded<DiscordGatewayDispatch>();

          yield* connector.connect({
            token: Redacted.make(FAKE_DISCORD_CONNECT_BOT_TOKEN),
            intents: CONNECT_GATEWAY_INTENTS,
            session: { load: Effect.succeedNone, save: () => Effect.void },
            onDispatch: (dispatch) => Effect.asVoid(Queue.offer(dispatches, dispatch)),
          });

          const status = yield* Effect.promise(readDiscordGateway);

          const message = yield* Effect.promise(() =>
            postAsDiscordUser({
              as: guild.people.grace.id,
              channelId: guild.channels.general,
              content: "Hello from Discord",
            }),
          );
          const redelivery = yield* Effect.promise(() =>
            redeliverDiscordDispatch({ type: GatewayDispatchEvents.MessageCreate, id: message.id }),
          );
          const creates = yield* Stream.fromQueue(dispatches).pipe(
            Stream.filter(
              ({ t, d }) =>
                t === GatewayDispatchEvents.MessageCreate &&
                Predicate.isRecord(d) &&
                d.id === message.id,
            ),
            Stream.take(2),
            Stream.runCollect,
          );

          return { status, redelivery, creates: [...creates] };
        }),
      ),
    );

    expect(received.status.liveSessions).toBeGreaterThan(0);
    expect(received.redelivery).toEqual({ redelivered: true });
    expect(received.creates).toHaveLength(2);
    expect(received.creates[0]?.d).toMatchObject({ content: "Hello from Discord" });
  });
});
