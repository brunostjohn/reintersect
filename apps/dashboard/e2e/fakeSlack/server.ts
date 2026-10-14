import type { AddressInfo } from "node:net";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { setTimeout as sleep } from "node:timers/promises";
import { createConnectBot } from "./bot";
import {
  createFakeSlackImportSwitch,
  FAKE_SLACK_NEXT_IMPORT_PATH,
  fakeSlackChatMethod,
  fakeSlackImportIdentity,
  isFakeSlackChatToken,
  seedFakeSlackChatMessages,
} from "./chatWorkspace";
import { authorizeSlackOidc, FAKE_SLACK_OIDC_AUTHORIZE_PATH, slackOidcMethod } from "./oidc";
import { fakeOpenRouterReply, OPENROUTER_PATH_PREFIX } from "./openRouter";
import { searchFakeSlackMessages } from "./search";
import { fakeTypeSafeReply, TYPESAFE_PATH_PREFIX } from "./typeSafe";
import {
  FAKE_SLACK_CHANNELS,
  FAKE_SLACK_USERS,
  type FakeSlackMessage,
  seedFakeSlackMessages,
} from "./workspace";

export const FAKE_SLACK_TEAM = { id: "T_FAKE", name: "Fake Slack", domain: "fake-slack" };

const SLACK_IMPORT_REQUIRED_USER_SCOPES = [
  "channels:read",
  "groups:read",
  "users:read",
  "users:read.email",
  "emoji:read",
  "bookmarks:read",
  "pins:read",
  "team:read",
  "chat:write",
  "files:read",
  "search:read",
];

export interface FakeSlackPost {
  readonly channel: string;
  readonly text: string;
}

const readBody = (request: IncomingMessage) =>
  new Promise<string>((resolve, reject) => {
    const chunks: Buffer[] = [];

    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    request.on("error", reject);
  });

const parseParams = (body: string, contentType: string | undefined) =>
  contentType?.includes("application/json")
    ? new Map(Object.entries(JSON.parse(body || "{}") as Record<string, string>))
    : new Map(new URLSearchParams(body));

const json = (response: ServerResponse, status: number, payload: unknown) => {
  response.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(payload));
};

const channelMembers = (channelId: string | undefined) =>
  FAKE_SLACK_CHANNELS.find((channel) => channel.id === channelId)?.members ?? [];

const FAKE_EMOJI_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
  "base64",
);

const FAKE_EMOJI_PATH = /^\/emoji\/[a-z0-9_-]+\.png$/;

const fakeEmojiList = (baseUrl: string) => ({
  shipit: `${baseUrl}/emoji/shipit.png`,
  partyparrot: `${baseUrl}/emoji/partyparrot.png`,
  parrot: "alias:partyparrot",
  fastparrot: "alias:partyparrot",
});

const PARAMS_ONLY_METHODS: Readonly<Record<string, (params: Map<string, string>) => unknown>> = {
  "auth.revoke": () => ({ ok: true, revoked: true }),
  "pins.list": () => ({ ok: true, items: [] }),
};

interface MethodResponseOptions {
  readonly method: string;
  readonly params: Map<string, string>;
  readonly posts: FakeSlackPost[];
  readonly messages: ReadonlyArray<FakeSlackMessage>;
  readonly baseUrl: string;
}

const methodResponse = ({ method, params, posts, messages, baseUrl }: MethodResponseOptions) => {
  const paramsOnly = PARAMS_ONLY_METHODS[method];

  if (paramsOnly) return paramsOnly(params);
  if (method === "search.messages") return searchFakeSlackMessages({ params, messages });
  if (method === "oauth.v2.access") {
    const { suffix, team } = fakeSlackImportIdentity(params.get("code"), FAKE_SLACK_TEAM);

    return {
      ok: true,
      app_id: "A_FAKE",
      access_token: `xoxb-fake-import${suffix}`,
      token_type: "bot",
      scope: "chat:write,chat:write.public",
      bot_user_id: "U_FAKE_IMPORT_BOT",
      authed_user: {
        id: "U_OWNER",
        access_token: `xoxp-fake${suffix}`,
        scope: SLACK_IMPORT_REQUIRED_USER_SCOPES.join(","),
        token_type: "user",
      },
      team: { id: team.id, name: team.name },
      enterprise: null,
      is_enterprise_install: false,
    };
  }
  if (method === "team.info") {
    return {
      ok: true,
      team: { ...FAKE_SLACK_TEAM, email_domain: "", icon: { image_default: true } },
    };
  }
  if (method === "conversations.list") {
    return { ok: true, channels: FAKE_SLACK_CHANNELS, response_metadata: { next_cursor: "" } };
  }
  if (method === "conversations.members") {
    return {
      ok: true,
      members: channelMembers(params.get("channel")),
      response_metadata: { next_cursor: "" },
    };
  }
  if (method === "users.list") {
    return { ok: true, members: FAKE_SLACK_USERS, response_metadata: { next_cursor: "" } };
  }
  if (method === "emoji.list") {
    return { ok: true, emoji: fakeEmojiList(baseUrl) };
  }
  if (method === "bookmarks.list") {
    return {
      ok: true,
      bookmarks:
        params.get("channel_id") === "C_ENGINEERING"
          ? [{ id: "Bk_RUNBOOK", title: "Runbook", link: "https://example.com/runbook" }]
          : [],
    };
  }
  if (method === "chat.postMessage") {
    const channel = params.get("channel") ?? "";

    posts.push({ channel, text: params.get("text") ?? "" });

    return { ok: true, channel, ts: `${Math.floor(Date.now() / 1000)}.000100` };
  }

  return { ok: false, error: "unknown_method" };
};

interface FakeReply {
  readonly status: number;
  readonly contentType: string;
  readonly body: string;
  readonly delayMs: number;
}

const send = (response: ServerResponse, reply: FakeReply) => {
  response.writeHead(reply.status, { "content-type": reply.contentType });
  response.end(reply.body);
};

interface FakeModelRoute {
  readonly prefix: string;
  readonly reply: (path: string, body: string) => FakeReply;
}

const FAKE_MODEL_ROUTES: ReadonlyArray<FakeModelRoute> = [
  { prefix: OPENROUTER_PATH_PREFIX, reply: fakeOpenRouterReply },
  { prefix: TYPESAFE_PATH_PREFIX, reply: fakeTypeSafeReply },
];

interface ServeModelOptions {
  readonly url: URL;
  readonly request: IncomingMessage;
  readonly response: ServerResponse;
}

const serveFakeModel = ({ url, request, response }: ServeModelOptions) => {
  const route = FAKE_MODEL_ROUTES.find(({ prefix }) => url.pathname.startsWith(prefix));

  if (route === undefined) return false;

  readBody(request)
    .then(async (body) => {
      const reply = route.reply(url.pathname.slice(route.prefix.length), body);

      await sleep(reply.delayMs);
      send(response, reply);
    })
    .catch(() => json(response, 500, { error: { code: 500, message: "fatal_error" } }));

  return true;
};

const emojiImage = (response: ServerResponse) => {
  response.writeHead(200, {
    "content-type": "image/png",
    "content-length": String(FAKE_EMOJI_PNG.byteLength),
  });
  response.end(FAKE_EMOJI_PNG);
};

interface AuthorizeRedirectOptions {
  readonly url: URL;
  readonly response: ServerResponse;
  readonly code: string;
}

const authorizeRedirect = ({ url, response, code }: AuthorizeRedirectOptions) => {
  const redirectUri = url.searchParams.get("redirect_uri");
  const state = url.searchParams.get("state");

  if (!(redirectUri && state)) {
    json(response, 400, { ok: false, error: "invalid_request" });
    return;
  }

  const target = new URL(redirectUri);

  target.searchParams.set("code", code);
  target.searchParams.set("state", state);
  response.writeHead(302, { location: target.toString() });
  response.end();
};

interface ConnectInspectionOptions {
  readonly url: URL;
  readonly request: IncomingMessage;
  readonly response: ServerResponse;
  readonly connectBot: ReturnType<typeof createConnectBot>;
}

interface AuthorizeOptions extends ConnectInspectionOptions {
  readonly nextImport: ReturnType<typeof createFakeSlackImportSwitch>;
}

interface ConnectPostOptions {
  readonly connectBot: ReturnType<typeof createConnectBot>;
  readonly url: URL;
  readonly body: string;
}

const connectPosts: Record<string, (options: ConnectPostOptions) => unknown> = {
  "/__e2e/connect/events": ({ connectBot, body }) => connectBot.forwardEvent(JSON.parse(body)),
  "/__e2e/connect/commands": ({ connectBot, url, body }) =>
    connectBot.forwardCommand(JSON.parse(body), url.origin),
  "/__e2e/connect/interactions": ({ connectBot, url, body }) =>
    connectBot.forwardInteraction(JSON.parse(body), url.origin),
  "/__e2e/connect/responses": ({ connectBot, url, body }) =>
    connectBot.recordResponse(url.toString(), body),
};

const serveConnectInspection = ({
  url,
  request,
  response,
  connectBot,
}: ConnectInspectionOptions) => {
  const channel = url.searchParams.get("channel");

  if (url.pathname === "/__e2e/connect/messages") {
    json(response, 200, connectBot.messages(channel));
    return true;
  }
  if (url.pathname === "/__e2e/connect/reactions") {
    json(response, 200, connectBot.reactions(channel));
    return true;
  }
  if (url.pathname === "/__e2e/connect/install") {
    json(response, 200, connectBot.install(channel));
    return true;
  }
  if (url.pathname === "/__e2e/connect/responses" && request.method !== "POST") {
    json(response, 200, connectBot.responses());
    return true;
  }
  if (request.method !== "POST") return false;

  const handle = connectPosts[url.pathname];

  if (handle === undefined) return false;

  readBody(request)
    .then((body) => handle({ connectBot, url, body }))
    .then((answer) => json(response, 200, answer))
    .catch(() => json(response, 500, { ok: false, error: "fatal_error" }));

  return true;
};

const serveAuthorize = ({ url, request, response, connectBot, nextImport }: AuthorizeOptions) => {
  if (url.pathname === "/oauth/v2/authorize") {
    authorizeRedirect({ url, response, code: connectBot.authorizeCode(url) ?? nextImport.code() });
    return true;
  }
  if (url.pathname === FAKE_SLACK_NEXT_IMPORT_PATH) {
    json(response, 200, nextImport.select(url.searchParams.get("workspace")));
    return true;
  }
  if (url.pathname === FAKE_SLACK_OIDC_AUTHORIZE_PATH) {
    authorizeSlackOidc({ request, response, url });
    return true;
  }

  return false;
};

const bearerToken = (authorization: string | undefined) =>
  authorization?.startsWith("Bearer ") ? authorization.slice("Bearer ".length) : undefined;

export const startFakeSlack = (port: number) => {
  const posts: FakeSlackPost[] = [];
  const startedAtSeconds = Math.floor(Date.now() / 1000);
  const messages = seedFakeSlackMessages(startedAtSeconds);
  const chatMessages = seedFakeSlackChatMessages(startedAtSeconds);
  const connectBot = createConnectBot(FAKE_SLACK_USERS);
  const nextImport = createFakeSlackImportSwitch();
  const messagesFor = (token: string | undefined) =>
    isFakeSlackChatToken(token) ? chatMessages : messages;

  const server = createServer((request, response) => {
    const baseUrl = `http://${request.headers.host ?? `127.0.0.1:${port}`}`;
    const url = new URL(request.url ?? "/", baseUrl);

    if (serveAuthorize({ url, request, response, connectBot, nextImport })) return;
    if (serveConnectInspection({ url, request, response, connectBot })) return;
    if (url.pathname === "/__e2e/posts") {
      json(response, 200, posts);
      return;
    }
    if (FAKE_EMOJI_PATH.test(url.pathname)) {
      emojiImage(response);
      return;
    }
    if (serveFakeModel({ url, request, response })) return;
    if (!url.pathname.startsWith("/api/")) {
      json(response, 404, { ok: false, error: "not_found" });
      return;
    }

    readBody(request)
      .then((body) => {
        const params = parseParams(body, request.headers["content-type"]);
        const method = url.pathname.slice(5);
        const token = params.get("token") ?? bearerToken(request.headers.authorization);

        json(
          response,
          200,
          slackOidcMethod({ method, params, token }) ??
            connectBot.respond({ method, params, token }) ??
            fakeSlackChatMethod({ method, params, token }) ??
            methodResponse({ method, params, posts, messages: messagesFor(token), baseUrl }),
        );
      })
      .catch(() => json(response, 500, { ok: false, error: "fatal_error" }));
  });

  return new Promise<{ port: number; close: () => Promise<void> }>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () =>
      resolve({
        port: (server.address() as AddressInfo).port,
        close: () =>
          new Promise<void>((closed) => {
            server.closeAllConnections();
            server.close(() => closed());
          }),
      }),
    );
  });
};

export const fakeSlackPosts = async () => {
  const response = await fetch(`${process.env.SLACK_API_BASE_URL}/__e2e/posts`);

  return (await response.json()) as FakeSlackPost[];
};
