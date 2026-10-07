import { describe, expect, it } from "@effect/vitest";
import { Effect, Encoding, Exit, Option, Redacted } from "effect";
import { DiscordNotConfiguredError, DiscordRequestError } from "#errors/discord";
import { CONNECT_BOT_PERMISSIONS } from "./permissions";
import { DiscordConnect } from "./service";
import {
  CONNECT_API,
  CONNECT_CONFIG,
  json,
  reply,
  type SentDiscordRequest,
  sentCalls,
  stubDiscord,
  withDiscordConnect,
} from "./testing";

const REDIRECT_URI = "https://api.reintersect.test/connect/discord/install/callback";

const formOf = (request: SentDiscordRequest | undefined) =>
  Object.fromEntries(new URLSearchParams(String(request?.body)));

const tokenReply = (guild?: unknown) =>
  json({ access_token: "user-token", token_type: "Bearer", scope: "identify", guild });

const userReply = json({ id: "U1", username: "ada", global_name: "Ada", avatar: "avatar-hash" });

describe("DiscordConnect install", () => {
  it.effect("builds the bot install URL with the Connect scopes and permissions", () => {
    const stub = stubDiscord([]);

    return Effect.gen(function* () {
      const discord = yield* DiscordConnect;

      const url = new URL(
        yield* discord.installUrl({
          state: "state-1",
          redirectUri: REDIRECT_URI,
          permissions: CONNECT_BOT_PERMISSIONS,
          guildId: "G1",
        }),
      );

      expect(`${url.origin}${url.pathname}`).toBe("https://discord.com/oauth2/authorize");
      expect(Object.fromEntries(url.searchParams)).toEqual({
        client_id: "app-1",
        scope: "bot applications.commands identify",
        permissions: CONNECT_BOT_PERMISSIONS.toString(),
        response_type: "code",
        redirect_uri: REDIRECT_URI,
        state: "state-1",
        integration_type: "0",
        guild_id: "G1",
      });
      expect(stub.sent).toEqual([]);
    }).pipe(withDiscordConnect(stub));
  });

  it.effect("leaves the server choice open and asks only for identity when signing in", () => {
    const stub = stubDiscord([]);

    return Effect.gen(function* () {
      const discord = yield* DiscordConnect;

      const install = new URL(
        yield* discord.installUrl({ state: "s", redirectUri: REDIRECT_URI, permissions: 8n }),
      );
      const identify = new URL(
        yield* discord.identifyUrl({ state: "state-2", redirectUri: REDIRECT_URI }),
      );

      expect(install.searchParams.has("guild_id")).toBe(false);
      expect(install.searchParams.get("permissions")).toBe("8");
      expect(`${identify.origin}${identify.pathname}`).toBe(
        "http://127.0.0.1:4010/oauth2/authorize",
      );
      expect(Object.fromEntries(identify.searchParams)).toEqual({
        client_id: "app-1",
        scope: "identify",
        response_type: "code",
        redirect_uri: REDIRECT_URI,
        state: "state-2",
      });
    }).pipe(
      withDiscordConnect(stub, [
        ...CONNECT_CONFIG,
        ["DISCORD_API_BASE_URL", "http://127.0.0.1:4010/api/"],
      ]),
    );
  });

  it.effect("fails only the call that needs a missing Connect credential", () => {
    const stub = stubDiscord([]);

    return Effect.gen(function* () {
      const discord = yield* DiscordConnect;

      const install = yield* Effect.exit(
        discord.installUrl({ state: "s", redirectUri: REDIRECT_URI, permissions: 8n }),
      );
      const exchange = yield* Effect.exit(
        discord.exchangeIdentifyCode({ code: "code", redirectUri: REDIRECT_URI }),
      );
      const guild = yield* Effect.exit(discord.guild("G1"));
      const publicKey = yield* Effect.exit(discord.publicKey);
      const commands = yield* Effect.exit(discord.bulkOverwriteGlobalCommands([]));

      expect(install).toStrictEqual(
        Exit.fail(new DiscordNotConfiguredError({ credential: "connectClientId" })),
      );
      expect(exchange).toStrictEqual(
        Exit.fail(new DiscordNotConfiguredError({ credential: "connectClientId" })),
      );
      expect(guild).toStrictEqual(
        Exit.fail(new DiscordNotConfiguredError({ credential: "connectBotToken" })),
      );
      expect(publicKey).toStrictEqual(
        Exit.fail(new DiscordNotConfiguredError({ credential: "connectPublicKey" })),
      );
      expect(commands).toStrictEqual(
        Exit.fail(new DiscordNotConfiguredError({ credential: "connectClientId" })),
      );
      expect(Option.isNone(discord.gatewayUrl)).toBe(true);
      expect(stub.sent).toEqual([]);
    }).pipe(withDiscordConnect(stub, []));
  });

  it.effect("names the missing client secret and exposes the configured credentials", () => {
    const stub = stubDiscord([]);

    return Effect.gen(function* () {
      const discord = yield* DiscordConnect;

      const exchange = yield* Effect.exit(
        discord.exchangeInstallCode({ code: "code", redirectUri: REDIRECT_URI }),
      );
      const clientId = yield* discord.clientId;
      const botToken = yield* discord.botToken;

      expect(exchange).toStrictEqual(
        Exit.fail(new DiscordNotConfiguredError({ credential: "connectClientSecret" })),
      );
      expect(clientId).toBe("app-1");
      expect(Redacted.value(botToken)).toBe("connect-bot-token");
      expect(String(botToken)).not.toContain("connect-bot-token");
      expect(discord.gatewayUrl).toEqual(Option.some("ws://127.0.0.1:4011"));
      expect(stub.sent).toEqual([]);
    }).pipe(
      withDiscordConnect(stub, [
        ["DISCORD_CONNECT_CLIENT_ID", "app-1"],
        ["DISCORD_CONNECT_BOT_TOKEN", "connect-bot-token"],
        ["DISCORD_GATEWAY_URL", "ws://127.0.0.1:4011/"],
      ]),
    );
  });

  it.effect("exchanges the install code for the server and installer, then revokes", () => {
    const stub = stubDiscord([
      tokenReply({ id: "G1", name: "Acme", icon: "icon-hash", owner_id: "U9", roles: [] }),
      userReply,
      () => reply(200, {}),
    ]);

    return Effect.gen(function* () {
      const discord = yield* DiscordConnect;

      const install = yield* discord.exchangeInstallCode({
        code: "install-code",
        redirectUri: REDIRECT_URI,
      });

      expect(install).toEqual({
        guild: {
          id: "G1",
          name: "Acme",
          icon: Option.some("icon-hash"),
          ownerId: Option.some("U9"),
        },
        installer: {
          id: "U1",
          username: "ada",
          globalName: Option.some("Ada"),
          avatar: Option.some("avatar-hash"),
        },
      });
      expect(sentCalls(stub.sent)).toEqual([
        `POST ${CONNECT_API}/oauth2/token`,
        `GET ${CONNECT_API}/users/@me`,
        `POST ${CONNECT_API}/oauth2/token/revoke`,
      ]);
      expect(formOf(stub.sent[0])).toEqual({
        grant_type: "authorization_code",
        code: "install-code",
        redirect_uri: REDIRECT_URI,
      });
      expect(stub.sent[0]?.headers).toMatchObject({
        Authorization: `Basic ${Encoding.encodeBase64("app-1:connect-secret")}`,
      });
      expect(stub.sent[1]?.headers).toMatchObject({ Authorization: "Bearer user-token" });
      expect(formOf(stub.sent[2])).toEqual({
        token: "user-token",
        token_type_hint: "access_token",
      });
    }).pipe(withDiscordConnect(stub));
  });

  it.effect("rejects an install exchange without a server and still revokes the token", () => {
    const stub = stubDiscord([tokenReply(), userReply, () => reply(200, {})]);

    return Effect.gen(function* () {
      const discord = yield* DiscordConnect;

      const exit = yield* Effect.exit(
        discord.exchangeInstallCode({ code: "install-code", redirectUri: REDIRECT_URI }),
      );

      expect(exit).toStrictEqual(
        Exit.fail(
          new DiscordRequestError({
            operation: "exchangeInstallCode",
            reason: "invalidRequest",
            status: null,
            code: null,
          }),
        ),
      );
      expect(stub.sent.map(({ url }) => url)).toEqual([
        `${CONNECT_API}/oauth2/token`,
        `${CONNECT_API}/users/@me`,
        `${CONNECT_API}/oauth2/token/revoke`,
      ]);
    }).pipe(withDiscordConnect(stub));
  });

  it.effect("exchanges an identify code for the person and revokes after a failed lookup", () => {
    const stub = stubDiscord([
      tokenReply(),
      json({ id: "U2", username: "grace", global_name: null, avatar: null }),
      () => reply(200, {}),
      tokenReply(),
      () => reply(401, { message: "401: Unauthorized", code: 0 }),
      () => reply(200, {}),
    ]);

    return Effect.gen(function* () {
      const discord = yield* DiscordConnect;

      const identity = yield* discord.exchangeIdentifyCode({
        code: "identify-code",
        redirectUri: REDIRECT_URI,
      });
      const failed = yield* Effect.exit(
        discord.exchangeIdentifyCode({ code: "identify-code", redirectUri: REDIRECT_URI }),
      );

      expect(identity).toEqual({
        id: "U2",
        username: "grace",
        globalName: Option.none(),
        avatar: Option.none(),
      });
      expect(failed).toStrictEqual(
        Exit.fail(
          new DiscordRequestError({
            operation: "currentUser",
            reason: "unauthorized",
            status: 401,
            code: 0,
          }),
        ),
      );
      expect(sentCalls(stub.sent).slice(3)).toEqual([
        `POST ${CONNECT_API}/oauth2/token`,
        `GET ${CONNECT_API}/users/@me`,
        `POST ${CONNECT_API}/oauth2/token/revoke`,
      ]);
    }).pipe(withDiscordConnect(stub));
  });
});
