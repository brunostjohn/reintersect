import { createServer, type IncomingMessage, type ServerResponse } from "node:http";

export const FAKE_SLACK_TEAM = { id: "T_FAKE", name: "Fake Slack", domain: "fake-slack" };

const SLACK_IMPORT_USER_SCOPES = [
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
];

const ALL_MEMBERS = ["U_ADA", "U_GRACE", "U_LINUS", "U_MARGARET"];

const CREATED_AT = 1_704_067_200;

export const FAKE_SLACK_CHANNELS = [
  { id: "C_GENERAL", name: "general", is_general: true, members: ALL_MEMBERS },
  { id: "C_ENGINEERING", name: "engineering", members: ["U_ADA", "U_LINUS"] },
  { id: "C_DESIGN", name: "design", members: ["U_GRACE", "U_MARGARET"] },
  { id: "C_INCIDENT_JAN", name: "incident-2026-01", members: ["U_ADA", "U_GRACE"] },
  { id: "C_INCIDENT_FEB", name: "incident-2026-02", members: ["U_ADA", "U_LINUS"] },
  { id: "C_OLD_LAUNCH", name: "old-launch", is_archived: true, members: [] },
].map((channel) => ({
  is_archived: false,
  is_general: false,
  is_private: false,
  is_member: true,
  num_members: channel.members.length,
  created: CREATED_AT,
  topic: { value: "" },
  purpose: { value: `Where #${channel.name} happens` },
  ...channel,
}));

const person = (id: string, name: string, email: string) => ({
  id,
  name: name.toLowerCase(),
  real_name: name,
  deleted: false,
  is_bot: false,
  is_admin: false,
  is_restricted: false,
  is_ultra_restricted: false,
  tz: "Europe/London",
  profile: { email, display_name: name, real_name: name, title: "" },
});

export const FAKE_SLACK_USERS = [
  person("U_ADA", "Ada Lovelace", "ada@fake-slack.test"),
  person("U_GRACE", "Grace Hopper", "grace@fake-slack.test"),
  person("U_LINUS", "Linus Pauling", "linus@fake-slack.test"),
  {
    ...person("U_MARGARET", "Margaret Hamilton", "margaret@fake-slack.test"),
    is_restricted: true,
  },
  { ...person("U_DEPLOYBOT", "Deploy Bot", ""), is_bot: true },
  { ...person("U_GONE", "Gone Person", "gone@fake-slack.test"), deleted: true },
  { ...person("USLACKBOT", "Slackbot", ""), is_bot: true },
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

interface MethodResponseOptions {
  readonly method: string;
  readonly params: Map<string, string>;
  readonly posts: FakeSlackPost[];
  readonly baseUrl: string;
}

const methodResponse = ({ method, params, posts, baseUrl }: MethodResponseOptions) => {
  if (method === "oauth.v2.access") {
    return {
      ok: true,
      app_id: "A_FAKE",
      authed_user: {
        id: "U_OWNER",
        access_token: "xoxp-fake",
        scope: SLACK_IMPORT_USER_SCOPES.join(","),
        token_type: "user",
      },
      team: { id: FAKE_SLACK_TEAM.id, name: FAKE_SLACK_TEAM.name },
      enterprise: null,
      is_enterprise_install: false,
    };
  }
  if (method === "auth.revoke") return { ok: true, revoked: true };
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
  if (method === "pins.list") return { ok: true, items: [] };
  if (method === "chat.postMessage") {
    const channel = params.get("channel") ?? "";

    posts.push({ channel, text: params.get("text") ?? "" });

    return { ok: true, channel, ts: `${Math.floor(Date.now() / 1000)}.000100` };
  }

  return { ok: false, error: "unknown_method" };
};

interface ProposalChannelInput {
  readonly id: string;
  readonly name: string;
}

interface ProposalClusterInput {
  readonly prefix: string;
  readonly channelIds: readonly string[];
}

interface ProposalInput {
  readonly channels: readonly ProposalChannelInput[];
  readonly clusters: readonly ProposalClusterInput[];
  foldHints?: ReadonlyArray<{ prefix: string; channelId: string }>;
}

interface ChatMessageInput {
  readonly role: string;
  readonly content: string | readonly { readonly type: string; readonly text?: string }[] | null;
}

interface ChatCompletionRequest {
  readonly model?: string;
  readonly messages?: readonly ChatMessageInput[];
  readonly tools?: readonly { readonly function: { readonly name: string } }[];
}

const PROPOSAL_INPUT = /<slack_channels>([\s\S]*?)<\/slack_channels>/;

const titleCase = (value: string) =>
  value
    .split(/[-_\s]+/)
    .filter((word) => word.length > 0)
    .map((word) => `${word.charAt(0).toUpperCase()}${word.slice(1)}`)
    .join(" ");

const messageText = (message: ChatMessageInput) =>
  typeof message.content === "string"
    ? message.content
    : (message.content ?? []).map((part) => part.text ?? "").join("");

const proposalInput = (request: ChatCompletionRequest) => {
  const prompt = (request.messages ?? []).filter((message) => message.role === "user").at(-1);
  const payload = prompt ? PROPOSAL_INPUT.exec(messageText(prompt))?.[1] : undefined;

  return payload === undefined ? undefined : (JSON.parse(payload) as ProposalInput);
};

const FOLD_TARGET = "Engineering";

const fakeProposal = ({ channels, clusters, foldHints = [] }: ProposalInput) => {
  const folded = new Set(foldHints.map((hint) => hint.channelId));
  const standingClusters = clusters
    .map((cluster) => ({
      ...cluster,
      channelIds: cluster.channelIds.filter((id) => !folded.has(id)),
    }))
    .filter((cluster) => cluster.channelIds.length > 0);
  const clustered = new Set(standingClusters.flatMap((cluster) => cluster.channelIds));

  return {
    groups: [
      ...standingClusters.map((cluster) => ({
        name: titleCase(cluster.prefix),
        emoji: "💬",
        channelIds: cluster.channelIds,
        reason: `Every channel that starts with ${cluster.prefix}`,
      })),
      ...channels
        .filter((channel) => !(clustered.has(channel.id) || folded.has(channel.id)))
        .map((channel) => ({
          name: titleCase(channel.name),
          emoji: "💬",
          channelIds: [channel.id],
          reason: "Kept as its own circle",
        })),
    ],
    folds: foldHints.map((hint) => ({
      channelId: hint.channelId,
      into: FOLD_TARGET,
      reason: `A short-lived ${hint.prefix} channel that reads as one conversation`,
    })),
    skipped: [],
  };
};

const chatCompletion = (request: ChatCompletionRequest, content: string) => {
  const tool = request.tools?.[0]?.function.name;
  const message =
    tool === undefined
      ? { role: "assistant", content }
      : {
          role: "assistant",
          content: null,
          tool_calls: [
            { id: "call_e2e", type: "function", function: { name: tool, arguments: content } },
          ],
        };

  return {
    id: `gen-e2e-${Date.now()}`,
    object: "chat.completion",
    created: Math.floor(Date.now() / 1000),
    model: request.model ?? "reintersect-e2e/circle-proposal",
    choices: [{ index: 0, message, finish_reason: tool === undefined ? "stop" : "tool_calls" }],
    usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
  };
};

const modelResponse = (response: ServerResponse, body: string) => {
  const request = JSON.parse(body || "{}") as ChatCompletionRequest;
  const input = proposalInput(request);

  if (input === undefined) {
    json(response, 503, {
      error: { code: 503, message: "The e2e model only proposes Slack circles" },
    });
    return;
  }

  json(response, 200, chatCompletion(request, JSON.stringify(fakeProposal(input))));
};

const emojiImage = (response: ServerResponse) => {
  response.writeHead(200, {
    "content-type": "image/png",
    "content-length": String(FAKE_EMOJI_PNG.byteLength),
  });
  response.end(FAKE_EMOJI_PNG);
};

const authorizeRedirect = (url: URL, response: ServerResponse) => {
  const redirectUri = url.searchParams.get("redirect_uri");
  const state = url.searchParams.get("state");

  if (!(redirectUri && state)) {
    json(response, 400, { ok: false, error: "invalid_request" });
    return;
  }

  const target = new URL(redirectUri);

  target.searchParams.set("code", "fake-code");
  target.searchParams.set("state", state);
  response.writeHead(302, { location: target.toString() });
  response.end();
};

export const startFakeSlack = (port: number) => {
  const posts: FakeSlackPost[] = [];

  const server = createServer((request, response) => {
    const baseUrl = `http://${request.headers.host ?? `127.0.0.1:${port}`}`;
    const url = new URL(request.url ?? "/", baseUrl);

    if (url.pathname === "/oauth/v2/authorize") {
      authorizeRedirect(url, response);
      return;
    }
    if (url.pathname === "/__e2e/posts") {
      json(response, 200, posts);
      return;
    }
    if (FAKE_EMOJI_PATH.test(url.pathname)) {
      emojiImage(response);
      return;
    }
    if (url.pathname === "/__openrouter/api/v1/chat/completions") {
      readBody(request)
        .then((body) => modelResponse(response, body))
        .catch(() => json(response, 500, { error: { code: 500, message: "fatal_error" } }));
      return;
    }
    if (!url.pathname.startsWith("/api/")) {
      json(response, 404, { ok: false, error: "not_found" });
      return;
    }

    readBody(request)
      .then((body) => {
        const params = parseParams(body, request.headers["content-type"]);

        json(
          response,
          200,
          methodResponse({ method: url.pathname.slice(5), params, posts, baseUrl }),
        );
      })
      .catch(() => json(response, 500, { ok: false, error: "fatal_error" }));
  });

  return new Promise<{ close: () => Promise<void> }>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () =>
      resolve({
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
