import type { IncomingMessage, ServerResponse } from "node:http";
import type { Duplex } from "node:stream";
import type { FakeDiscordConnect } from "./connectEmulator";
import type { ConnectHttpOptions } from "./types";
import { connect as connectTcp } from "node:net";
import { DISCORD_EMULATOR_CONNECT_APP } from "@reintersect/effect/test/discordEmulator";
import { Array, Effect, Option, Predicate, pipe } from "effect";
import { FAKE_DISCORD_GATEWAY_PATH, FAKE_DISCORD_USER_COOKIE } from "./connectClient";

const API_PREFIX = "/api/v10/";

const UNAUTHENTICATED_PATH = /^\/api\/v10\/(?:webhooks|interactions)\//;

const CONNECT_BEARER_PREFIX = "Bearer emulated-discord-access-token-";

const LOOPBACK = "127.0.0.1";

interface GatewayUpgradeOptions {
  readonly connect: FakeDiscordConnect;
  readonly request: IncomingMessage;
  readonly socket: Duplex;
  readonly head: Buffer;
}

const basicClientId = (authorization: string) =>
  Buffer.from(authorization.slice("Basic ".length), "base64").toString("utf8").split(":")[0];

export const isConnectAuthorize = (url: URL) =>
  url.pathname === "/oauth2/authorize" &&
  url.searchParams.get("client_id") === DISCORD_EMULATOR_CONNECT_APP.clientId;

export const isConnectApiRequest = (request: IncomingMessage, url: URL) => {
  if (!url.pathname.startsWith(API_PREFIX)) return false;

  const { authorization } = request.headers;

  if (authorization === undefined) return UNAUTHENTICATED_PATH.test(url.pathname);

  return (
    authorization === `Bot ${DISCORD_EMULATOR_CONNECT_APP.botToken}` ||
    authorization.startsWith(CONNECT_BEARER_PREFIX) ||
    (authorization.startsWith("Basic ") &&
      basicClientId(authorization) === DISCORD_EMULATOR_CONNECT_APP.clientId)
  );
};

const readRaw = (request: IncomingMessage) =>
  new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];

    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => resolve(Buffer.concat(chunks)));
    request.on("error", reject);
  });

const forwardedBody = async (contentType: string, raw: Buffer) => {
  if (raw.byteLength === 0) return undefined;
  if (contentType.startsWith("application/x-www-form-urlencoded")) {
    return new URLSearchParams(raw.toString("utf8"));
  }
  if (contentType.startsWith("multipart/form-data")) {
    const form = await new Request(`http://${LOOPBACK}/upload`, {
      method: "POST",
      headers: { "content-type": contentType },
      body: new Uint8Array(raw),
    }).formData();

    return form;
  }

  return raw.toString("utf8");
};

const stringHeaders = (request: IncomingMessage) =>
  Object.fromEntries(
    Array.filter(Object.entries(request.headers), (entry): entry is [string, string] =>
      Predicate.isString(entry[1]),
    ),
  );

export const forwardToEmulator = async ({
  connect,
  request,
  response,
  url,
}: ConnectHttpOptions) => {
  const raw = await readRaw(request);
  const reply = await connect.emulator.transport.makeRequest(url.toString(), {
    method: request.method ?? "GET",
    headers: stringHeaders(request),
    body: await forwardedBody(request.headers["content-type"] ?? "", raw),
  });
  const text = await reply.text();

  response.writeHead(reply.status, Object.fromEntries(reply.headers));
  response.end(text);
};

const cookieValue = (request: IncomingMessage, name: string) =>
  pipe(
    Option.fromNullable(request.headers.cookie),
    Option.flatMap((header) =>
      Array.findFirst(header.split(";"), (part) => part.trim().startsWith(`${name}=`)),
    ),
    Option.map((part) => decodeURIComponent(part.trim().slice(name.length + 1))),
  );

const guildOwner = (connect: FakeDiscordConnect, guildId: Option.Option<string>) =>
  connect.run(
    Effect.map(connect.emulator.snapshot, ({ guilds }) =>
      Option.flatMap(guildId, (id) =>
        Option.map(
          Array.findFirst(guilds, (guild) => guild.id === id),
          ({ ownerId }) => ownerId,
        ),
      ),
    ),
  );

const redirect = (response: ServerResponse, location: URL) => {
  response.writeHead(302, { location: location.toString() });
  response.end();
};

export const authorizeConnect = async ({ connect, request, response, url }: ConnectHttpOptions) => {
  const redirectUri = url.searchParams.get("redirect_uri");

  if (redirectUri === null) {
    response.writeHead(400, { "content-type": "application/json" });
    response.end(JSON.stringify({ error: "invalid_request" }));
    return;
  }

  const guildId = Option.fromNullable(url.searchParams.get("guild_id"));
  const signedIn = cookieValue(request, FAKE_DISCORD_USER_COOKIE);
  const userId = Option.isSome(signedIn) ? signedIn : await guildOwner(connect, guildId);

  if (Option.isNone(userId)) {
    const denied = new URL(redirectUri);

    denied.searchParams.set("error", "access_denied");
    denied.searchParams.set("state", url.searchParams.get("state") ?? "");
    redirect(response, denied);
    return;
  }

  const granted = await connect.run(
    connect.emulator.authorize({
      authorizeUrl: url.toString(),
      userId: userId.value,
      guildId: Option.getOrUndefined(guildId),
    }),
  );
  const callback = new URL(granted.redirectUri);
  const permissions = url.searchParams.get("permissions");

  callback.searchParams.set("code", granted.code);
  callback.searchParams.set("state", granted.state);
  if (Option.isSome(granted.guildId)) callback.searchParams.set("guild_id", granted.guildId.value);
  if (permissions !== null) callback.searchParams.set("permissions", permissions);
  redirect(response, callback);
};

const upgradeRequestHead = (request: IncomingMessage) => {
  const headers = Array.map(
    Array.chunksOf(request.rawHeaders, 2),
    ([name, value]) => `${name}: ${value}`,
  );

  return `GET ${request.url ?? FAKE_DISCORD_GATEWAY_PATH} HTTP/1.1\r\n${headers.join("\r\n")}\r\n\r\n`;
};

export const proxyGatewayUpgrade = ({ connect, request, socket, head }: GatewayUpgradeOptions) => {
  const upstream = connectTcp(connect.gatewayPort, LOOPBACK, () => {
    upstream.write(upgradeRequestHead(request));
    upstream.write(head);
    socket.pipe(upstream);
    upstream.pipe(socket);
  });
  const closeBoth = () => {
    socket.destroy();
    upstream.destroy();
  };

  upstream.on("error", closeBoth);
  upstream.on("close", closeBoth);
  socket.on("error", closeBoth);
  socket.on("close", closeBoth);
};
