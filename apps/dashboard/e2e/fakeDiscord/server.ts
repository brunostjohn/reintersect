import type { AddressInfo } from "node:net";
import type { Duplex } from "node:stream";
import type { FakeDiscordConnect } from "./connectEmulator";
import type { FakeDiscordPost, FakeDiscordReply, FakeDiscordState } from "./routes";
import type { ConnectHttpOptions } from "./types";
import { randomInt } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { msToSnowflake } from "@reintersect/discord-export";
import { Option } from "effect";
import { FAKE_DISCORD_GATEWAY_PATH } from "./connectClient";
import { serveConnectControl } from "./connectControl";
import { startDiscordConnectEmulator } from "./connectEmulator";
import {
  authorizeConnect,
  forwardToEmulator,
  isConnectApiRequest,
  isConnectAuthorize,
  proxyGatewayUpgrade,
} from "./connectHttp";
import { FAKE_DISCORD_INSTALLER, fakeDiscordGuildSummary } from "./guild";
import { seedFakeDiscordHistory } from "./history";
import { botRoute, NOT_FOUND } from "./routes";
import { FAKE_DISCORD_PNG } from "./wire";

export type { FakeDiscordPost } from "./routes";

export const FAKE_DISCORD_CODE_PREFIX = "fake-discord-code-";

export const FAKE_DISCORD_ADMINISTRATOR = "8";

export const FAKE_DISCORD_INSTALL_OVERRIDES = {
  permissions: "e2e_permissions",
  error: "e2e_error",
};

const API_PREFIX = "/api/v10";

const CDN_PREFIX = "/cdn/";

const ACCESS_TOKEN_PREFIX = "fake-discord-access-";

const SNOWFLAKE_SEQUENCE_LIMIT = 4_194_304;

const readBody = (request: IncomingMessage) =>
  new Promise<string>((resolve, reject) => {
    const chunks: Buffer[] = [];

    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    request.on("error", reject);
  });

const send = (response: ServerResponse, { status, body }: FakeDiscordReply) => {
  if (body === undefined) {
    response.writeHead(status);
    response.end();
    return;
  }

  response.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(body));
};

const redirect = (response: ServerResponse, location: URL) => {
  response.writeHead(302, { location: location.toString() });
  response.end();
};

const png = (response: ServerResponse) => {
  response.writeHead(200, {
    "content-type": "image/png",
    "content-length": String(FAKE_DISCORD_PNG.byteLength),
  });
  response.end(FAKE_DISCORD_PNG);
};

export const mintFakeDiscordGuildId = () =>
  (BigInt(msToSnowflake(Date.now())) + BigInt(randomInt(SNOWFLAKE_SEQUENCE_LIMIT))).toString();

const authorize = (state: FakeDiscordState, url: URL, response: ServerResponse) => {
  const redirectUri = url.searchParams.get("redirect_uri");
  const callbackState = url.searchParams.get("state");

  if (!(redirectUri && callbackState)) {
    send(response, { status: 400, body: { error: "invalid_request" } });
    return;
  }

  const target = new URL(redirectUri);
  const error = url.searchParams.get(FAKE_DISCORD_INSTALL_OVERRIDES.error);

  target.searchParams.set("state", callbackState);

  if (error) {
    target.searchParams.set("error", error);
    target.searchParams.set("error_description", "The resource owner denied the request");
    redirect(response, target);
    return;
  }

  const guildId = url.searchParams.get("guild_id") ?? mintFakeDiscordGuildId();

  state.departed.delete(guildId);
  target.searchParams.set("code", `${FAKE_DISCORD_CODE_PREFIX}${guildId}`);
  target.searchParams.set("guild_id", guildId);
  target.searchParams.set(
    "permissions",
    url.searchParams.get(FAKE_DISCORD_INSTALL_OVERRIDES.permissions) ?? FAKE_DISCORD_ADMINISTRATOR,
  );
  redirect(response, target);
};

const hasScheme = (request: IncomingMessage, scheme: "Basic" | "Bearer" | "Bot") =>
  request.headers.authorization?.startsWith(`${scheme} `) ?? false;

const UNAUTHORIZED: FakeDiscordReply = {
  status: 401,
  body: { message: "401: Unauthorized", code: 0 },
};

const exchangeCode = (form: URLSearchParams): FakeDiscordReply => {
  const code = form.get("code") ?? "";

  if (
    form.get("grant_type") !== "authorization_code" ||
    !code.startsWith(FAKE_DISCORD_CODE_PREFIX)
  ) {
    return { status: 400, body: { error: "invalid_grant" } };
  }

  const guildId = code.slice(FAKE_DISCORD_CODE_PREFIX.length);

  return {
    status: 200,
    body: {
      access_token: `${ACCESS_TOKEN_PREFIX}${guildId}`,
      token_type: "Bearer",
      expires_in: 604_800,
      refresh_token: `fake-discord-refresh-${guildId}`,
      scope: "bot identify",
      guild: fakeDiscordGuildSummary(guildId),
    },
  };
};

const apiRoute = (state: FakeDiscordState, request: IncomingMessage, url: URL, body: string) => {
  const path = url.pathname.slice(API_PREFIX.length);

  if (path === "/oauth2/token" || path === "/oauth2/token/revoke") {
    if (!hasScheme(request, "Basic")) return UNAUTHORIZED;

    return path === "/oauth2/token"
      ? exchangeCode(new URLSearchParams(body))
      : { status: 200, body: {} };
  }
  if (path === "/users/@me" && request.method === "GET") {
    const token = request.headers.authorization ?? "";

    return token.startsWith(`Bearer ${ACCESS_TOKEN_PREFIX}`)
      ? { status: 200, body: FAKE_DISCORD_INSTALLER }
      : UNAUTHORIZED;
  }
  if (!hasScheme(request, "Bot")) return UNAUTHORIZED;

  return botRoute(state, {
    method: request.method ?? "GET",
    path,
    query: url.searchParams,
    body,
  });
};

const E2E_READERS: Readonly<Record<string, (state: FakeDiscordState) => unknown>> = {
  "/__e2e/discord/posts": (state) => state.posts,
  "/__e2e/discord/left": (state) => state.leaves,
};

const INTERNAL_ERROR: FakeDiscordReply = {
  status: 500,
  body: { message: "500: Internal Server Error", code: 0 },
};

const serveConnect = (options: ConnectHttpOptions) => {
  const { request, response, url } = options;
  const failed = () => send(response, INTERNAL_ERROR);

  if (serveConnectControl(options)) return true;
  if (isConnectAuthorize(url)) {
    authorizeConnect(options).catch(failed);
    return true;
  }
  if (isConnectApiRequest(request, url)) {
    forwardToEmulator(options).catch(failed);
    return true;
  }

  return false;
};

interface HandleOptions {
  readonly state: FakeDiscordState;
  readonly connect: FakeDiscordConnect;
  readonly request: IncomingMessage;
  readonly response: ServerResponse;
}

const handle = ({ state, connect, request, response }: HandleOptions) => {
  const url = new URL(request.url ?? "/", "http://127.0.0.1");

  if (serveConnect({ connect, request, response, url })) return;

  const reader = E2E_READERS[url.pathname];

  if (url.pathname === "/oauth2/authorize") return authorize(state, url, response);
  if (reader) return send(response, { status: 200, body: reader(state) });
  if (url.pathname.startsWith(CDN_PREFIX)) return png(response);
  if (!url.pathname.startsWith(`${API_PREFIX}/`)) return send(response, NOT_FOUND);

  readBody(request)
    .then((body) => send(response, apiRoute(state, request, url, body)))
    .catch(() => send(response, INTERNAL_ERROR));
};

const listen = (port: number) =>
  new Promise<ReturnType<typeof createServer>>((resolve, reject) => {
    const server = createServer();

    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => resolve(server));
  });

export const startFakeDiscord = async (port: number) => {
  const server = await listen(port);
  const actualPort = (server.address() as AddressInfo).port;
  const state: FakeDiscordState = {
    history: seedFakeDiscordHistory({
      nowMs: Date.now(),
      cdnBaseUrl: `http://127.0.0.1:${actualPort}/cdn`,
    }),
    posts: [],
    leaves: [],
    departed: new Set(),
  };

  const connect = await startDiscordConnectEmulator();
  const gatewaySockets = new Set<Duplex>();

  server.on("request", (request, response) => handle({ state, connect, request, response }));
  server.on("upgrade", (request: IncomingMessage, socket: Duplex, head: Buffer) => {
    const { pathname } = new URL(request.url ?? "/", "http://127.0.0.1");

    if (pathname === FAKE_DISCORD_GATEWAY_PATH) {
      gatewaySockets.add(socket);
      socket.once("close", () => gatewaySockets.delete(socket));
      proxyGatewayUpgrade({ connect, request, socket, head });
      return;
    }

    socket.destroy();
  });

  return {
    port: actualPort,
    close: async () => {
      await new Promise<void>((closed) => {
        server.close(() => closed());
        server.closeAllConnections();
        gatewaySockets.forEach((socket) => {
          socket.destroy();
        });
      });
      await connect.dispose();
    },
  };
};

export const fakeDiscordOrigin = () =>
  Option.getOrThrow(
    Option.map(
      Option.fromNullable(process.env.DISCORD_API_BASE_URL),
      (base) => new URL(base).origin,
    ),
  );

export const fakeDiscordPosts = async () => {
  const response = await fetch(`${fakeDiscordOrigin()}/__e2e/discord/posts`);

  return (await response.json()) as FakeDiscordPost[];
};

export const fakeDiscordLeftGuilds = async () => {
  const response = await fetch(`${fakeDiscordOrigin()}/__e2e/discord/left`);

  return (await response.json()) as string[];
};
