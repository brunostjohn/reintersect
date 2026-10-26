import { createHmac, randomBytes } from "node:crypto";

export const E2E_SLACK_CONNECT_SIGNING_SECRET = "e2e-slack-connect-signing-secret";

export const FAKE_CONNECT_APP_ID = "AFAKECONNECT";

export const FAKE_CONNECT_CHANNEL_NAME = "connect-general";

const CONNECT_AUTHORIZE_CODE = "fake-connect-code";

const CONNECT_BOT_SCOPES = [
  "channels:history",
  "groups:history",
  "channels:read",
  "groups:read",
  "channels:join",
  "chat:write",
  "chat:write.customize",
  "users:read",
  "users:read.email",
  "usergroups:read",
  "files:read",
  "reactions:read",
  "reactions:write",
  "pins:write",
  "team:read",
  "commands",
];

const RUN_TAG = randomBytes(3).toString("hex").toUpperCase();

const E2E_BACKEND_URL = `http://127.0.0.1:${process.env.STACK_E2E_BACKEND_PORT ?? "3007"}`;

interface FakeConnectChannel {
  readonly id: string;
  readonly name: string;
  readonly is_private: boolean;
  readonly is_archived: boolean;
  readonly is_general: boolean;
  is_member: boolean;
  readonly num_members: number;
  readonly created: number;
  readonly topic: { readonly value: string };
  readonly purpose: { readonly value: string };
}

interface FakeConnectInstall {
  readonly teamId: string;
  readonly teamName: string;
  readonly domain: string;
  readonly botUserId: string;
  readonly token: string;
  readonly channels: FakeConnectChannel[];
  revoked: boolean;
}

export interface FakeConnectUpdate {
  readonly text: string;
  readonly blocks: unknown;
}

export interface FakeConnectMessage {
  readonly channel: string;
  readonly teamId: string;
  readonly ts: string;
  text: string;
  blocks: unknown;
  readonly username: string | null;
  readonly icon_url: string | null;
  readonly thread_ts: string | null;
  readonly reply_broadcast: boolean | null;
  readonly metadata: unknown;
  pinned: boolean;
  deleted: boolean;
  readonly updates: FakeConnectUpdate[];
}

export interface FakeConnectReaction {
  readonly channel: string;
  readonly ts: string;
  readonly name: string;
  readonly user: string;
}

export interface FakeConnectInstallInfo {
  readonly teamId: string;
  readonly teamName: string;
  readonly appId: string;
  readonly botUserId: string;
}

type BotMethod = (install: FakeConnectInstall, params: Map<string, string>) => unknown;

interface ConnectRespondOptions {
  readonly method: string;
  readonly params: Map<string, string>;
  readonly token: string | undefined;
}

interface FakeSlackPerson {
  readonly id: string;
}

interface ForwardEventBody {
  readonly team_id: string;
  readonly event: Record<string, unknown>;
  readonly event_id?: string;
}

interface ForwardCommandBody {
  readonly team_id: string;
  readonly channel_id: string;
  readonly user_id: string;
  readonly text: string;
}

interface ForwardInteractionBody {
  readonly team_id: string;
  readonly channel_id: string;
  readonly user_id: string;
  readonly action_id: string;
  readonly value: string;
}

export interface FakeConnectResponse {
  readonly url: string;
  readonly body: unknown;
}

const fakeChannel = (id: string, name: string, overrides: Partial<FakeConnectChannel> = {}) => ({
  id,
  name,
  is_private: false,
  is_archived: false,
  is_general: false,
  is_member: true,
  num_members: 3,
  created: 1_704_067_200,
  topic: { value: "" },
  purpose: { value: `Where #${name} happens` },
  ...overrides,
});

const installChannels = (tag: string) => [
  fakeChannel(`C${tag}GEN`, FAKE_CONNECT_CHANNEL_NAME, { is_general: true }),
  fakeChannel(`C${tag}RND`, "connect-random", { is_member: false }),
  fakeChannel(`G${tag}PRV`, "connect-private", { is_private: true }),
  fakeChannel(`C${tag}OLD`, "connect-archive", { is_archived: true, is_member: false }),
];

const parseJson = (value: string | undefined) => (value ? (JSON.parse(value) as unknown) : null);

const parseResponseBody = (text: string) => {
  try {
    return parseJson(text);
  } catch {
    return text;
  }
};

const parseFlag = (value: string | undefined) => (value === undefined ? null : value === "true");

interface SlackUserOptions {
  readonly people: ReadonlyArray<FakeSlackPerson>;
  readonly userId: string;
  readonly teamId: string;
}

const slackUser = ({ people, userId, teamId }: SlackUserOptions) => {
  const known = people.find(({ id }) => id === userId);

  return known
    ? { ...known, team_id: teamId, is_stranger: false }
    : {
        id: userId,
        team_id: teamId,
        name: userId.toLowerCase(),
        real_name: `Slack ${userId}`,
        deleted: false,
        is_bot: false,
        profile: { display_name: `Slack ${userId}`, real_name: `Slack ${userId}` },
      };
};

const sign = (timestamp: string, body: string) =>
  `v0=${createHmac("sha256", E2E_SLACK_CONNECT_SIGNING_SECRET)
    .update(`v0:${timestamp}:${body}`)
    .digest("hex")}`;

interface SignedPostOptions {
  readonly path: string;
  readonly contentType: string;
  readonly body: string;
}

const postSigned = async ({ path, contentType, body }: SignedPostOptions) => {
  const timestamp = String(Math.floor(Date.now() / 1000));
  const response = await fetch(`${E2E_BACKEND_URL}${path}`, {
    method: "POST",
    headers: {
      "content-type": contentType,
      "x-slack-request-timestamp": timestamp,
      "x-slack-signature": sign(timestamp, body),
    },
    body,
  });
  const text = await response.text();

  return { status: response.status, body: parseResponseBody(text) };
};

export const createConnectBot = (people: ReadonlyArray<FakeSlackPerson>) => {
  const installs: FakeConnectInstall[] = [];
  const messages: FakeConnectMessage[] = [];
  const reactions: FakeConnectReaction[] = [];
  const responses: FakeConnectResponse[] = [];
  const clock = { sequence: 0 };

  const nextTs = () => {
    clock.sequence += 1;

    return `${Math.floor(Date.now() / 1000)}.${String(clock.sequence % 1_000_000).padStart(6, "0")}`;
  };

  const mintInstall = () => {
    const tag = `${RUN_TAG}${installs.length + 1}`;
    const install = {
      teamId: `T${tag}`,
      teamName: `Fake Connect ${tag}`,
      domain: `fake-connect-${tag.toLowerCase()}`,
      botUserId: `U${tag}BOT`,
      token: `xoxb-connect-${tag.toLowerCase()}`,
      channels: installChannels(tag),
      revoked: false,
    };

    installs.push(install);

    return install;
  };

  const findChannel = (install: FakeConnectInstall, channelId: string | undefined) =>
    install.channels.find(({ id }) => id === channelId);

  const findMessage = (channelId: string | undefined, ts: string | undefined) =>
    messages.find((message) => message.channel === channelId && message.ts === ts);

  const postMessage = (install: FakeConnectInstall, params: Map<string, string>) => {
    const channelId = params.get("channel") ?? "";

    if (!findChannel(install, channelId)) return { ok: false, error: "channel_not_found" };

    const message: FakeConnectMessage = {
      channel: channelId,
      teamId: install.teamId,
      ts: nextTs(),
      text: params.get("text") ?? "",
      blocks: parseJson(params.get("blocks")),
      username: params.get("username") ?? null,
      icon_url: params.get("icon_url") ?? null,
      thread_ts: params.get("thread_ts") ?? null,
      reply_broadcast: parseFlag(params.get("reply_broadcast")),
      metadata: parseJson(params.get("metadata")),
      pinned: false,
      deleted: false,
      updates: [],
    };

    messages.push(message);

    return { ok: true, channel: channelId, ts: message.ts, message: { ts: message.ts } };
  };

  const updateMessage = (params: Map<string, string>) => {
    const message = findMessage(params.get("channel"), params.get("ts"));

    if (!message || message.deleted) return { ok: false, error: "message_not_found" };

    message.text = params.get("text") ?? message.text;
    message.blocks = parseJson(params.get("blocks")) ?? message.blocks;
    message.updates.push({ text: message.text, blocks: message.blocks });

    return { ok: true, channel: message.channel, ts: message.ts, text: message.text };
  };

  const deleteMessage = (params: Map<string, string>) => {
    const message = findMessage(params.get("channel"), params.get("ts"));

    if (!message) return { ok: false, error: "message_not_found" };

    message.deleted = true;

    return { ok: true, channel: message.channel, ts: message.ts };
  };

  const pinMessage = (params: Map<string, string>) => {
    const message = findMessage(params.get("channel"), params.get("timestamp"));

    if (!message) return { ok: false, error: "message_not_found" };
    if (message.pinned) return { ok: false, error: "already_pinned" };

    message.pinned = true;

    return { ok: true };
  };

  const unpinMessage = (params: Map<string, string>) => {
    const message = findMessage(params.get("channel"), params.get("timestamp"));

    if (!message?.pinned) return { ok: false, error: "no_pin" };

    message.pinned = false;

    return { ok: true };
  };

  const reactionOf = (install: FakeConnectInstall, params: Map<string, string>) => ({
    channel: params.get("channel") ?? "",
    ts: params.get("timestamp") ?? "",
    name: params.get("name") ?? "",
    user: install.botUserId,
  });

  const sameReaction = (left: FakeConnectReaction) => (right: FakeConnectReaction) =>
    left.channel === right.channel &&
    left.ts === right.ts &&
    left.name === right.name &&
    left.user === right.user;

  const addReaction = (install: FakeConnectInstall, params: Map<string, string>) => {
    const reaction = reactionOf(install, params);

    if (reactions.some(sameReaction(reaction))) return { ok: false, error: "already_reacted" };

    reactions.push(reaction);

    return { ok: true };
  };

  const removeReaction = (install: FakeConnectInstall, params: Map<string, string>) => {
    const index = reactions.findIndex(sameReaction(reactionOf(install, params)));

    if (index === -1) return { ok: false, error: "no_reaction" };

    reactions.splice(index, 1);

    return { ok: true };
  };

  const messageReactions = (params: Map<string, string>) => {
    const onMessage = reactions.filter(
      ({ channel, ts }) => channel === params.get("channel") && ts === params.get("timestamp"),
    );
    const names = [...new Set(onMessage.map(({ name }) => name))];

    return {
      ok: true,
      type: "message",
      message: {
        reactions: names.map((name) => {
          const users = onMessage
            .filter((reaction) => reaction.name === name)
            .map(({ user }) => user);

          return { name, users, count: users.length };
        }),
      },
    };
  };

  const conversationInfo = (install: FakeConnectInstall, params: Map<string, string>) => {
    const found = findChannel(install, params.get("channel"));

    return found
      ? { ok: true, channel: { ...found, is_ext_shared: false, context_team_id: install.teamId } }
      : { ok: false, error: "channel_not_found" };
  };

  const joinConversation = (install: FakeConnectInstall, params: Map<string, string>) => {
    const found = findChannel(install, params.get("channel"));

    if (!found) return { ok: false, error: "channel_not_found" };

    found.is_member = true;

    return { ok: true, channel: { id: found.id, name: found.name, is_private: found.is_private } };
  };

  const botMethods: Record<string, BotMethod> = {
    "auth.revoke": (install) => {
      install.revoked = true;
      return { ok: true, revoked: true };
    },
    "team.info": (install) => ({
      ok: true,
      team: {
        id: install.teamId,
        name: install.teamName,
        domain: install.domain,
        email_domain: "",
        icon: { image_default: true },
      },
    }),
    "conversations.list": (install) => ({
      ok: true,
      channels: install.channels.filter(({ is_archived }) => !is_archived),
      response_metadata: { next_cursor: "" },
    }),
    "conversations.info": conversationInfo,
    "conversations.join": joinConversation,
    "chat.postMessage": postMessage,
    "chat.update": (_install, params) => updateMessage(params),
    "chat.delete": (_install, params) => deleteMessage(params),
    "pins.add": (_install, params) => pinMessage(params),
    "pins.remove": (_install, params) => unpinMessage(params),
    "users.info": (install, params) => ({
      ok: true,
      user: slackUser({ people, userId: params.get("user") ?? "", teamId: install.teamId }),
    }),
    "usergroups.list": () => ({ ok: true, usergroups: [] }),
    "files.info": () => ({ ok: false, error: "file_not_found" }),
    "reactions.add": addReaction,
    "reactions.remove": removeReaction,
    "reactions.get": (_install, params) => messageReactions(params),
  };

  const botMethod = (install: FakeConnectInstall, method: string, params: Map<string, string>) =>
    install.revoked
      ? { ok: false, error: "token_revoked" }
      : (botMethods[method]?.(install, params) ?? { ok: false, error: "unknown_method" });

  return {
    authorizeCode: (url: URL) =>
      (url.searchParams.get("scope") ?? "").length > 0 && !url.searchParams.has("user_scope")
        ? CONNECT_AUTHORIZE_CODE
        : undefined,
    respond: ({ method, params, token }: ConnectRespondOptions) => {
      if (method === "oauth.v2.access" && params.get("code") === CONNECT_AUTHORIZE_CODE) {
        const install = mintInstall();

        return {
          ok: true,
          access_token: install.token,
          token_type: "bot",
          scope: CONNECT_BOT_SCOPES.join(","),
          bot_user_id: install.botUserId,
          app_id: FAKE_CONNECT_APP_ID,
          team: { id: install.teamId, name: install.teamName },
          enterprise: null,
          is_enterprise_install: false,
          authed_user: { id: "U_ADA" },
        };
      }

      const install = installs.find((candidate) => candidate.token === token);

      return install ? botMethod(install, method, params) : undefined;
    },
    messages: (channelId: string | null) =>
      channelId === null ? messages : messages.filter(({ channel }) => channel === channelId),
    reactions: (channelId: string | null) =>
      channelId === null ? reactions : reactions.filter(({ channel }) => channel === channelId),
    install: (channelId: string | null) => {
      const found = installs.find((candidate) => findChannel(candidate, channelId ?? ""));

      return found
        ? ({
            teamId: found.teamId,
            teamName: found.teamName,
            appId: FAKE_CONNECT_APP_ID,
            botUserId: found.botUserId,
          } satisfies FakeConnectInstallInfo)
        : null;
    },
    forwardEvent: ({ team_id, event, event_id }: ForwardEventBody) =>
      postSigned({
        path: "/connect/slack/events",
        contentType: "application/json",
        body: JSON.stringify({
          token: "e2e",
          type: "event_callback",
          team_id,
          api_app_id: FAKE_CONNECT_APP_ID,
          event,
          event_id: event_id ?? `Ev${randomBytes(8).toString("hex").toUpperCase()}`,
          event_time: Math.floor(Date.now() / 1000),
        }),
      }),
    forwardCommand: (
      { team_id, channel_id, user_id, text }: ForwardCommandBody,
      fakeSlackOrigin: string,
    ) =>
      postSigned({
        path: "/connect/slack/commands",
        contentType: "application/x-www-form-urlencoded",
        body: new URLSearchParams({
          token: "e2e",
          team_id,
          api_app_id: FAKE_CONNECT_APP_ID,
          channel_id,
          user_id,
          command: "/reintersect",
          text,
          response_url: `${fakeSlackOrigin}/__e2e/connect/responses`,
          trigger_id: `trigger-${randomBytes(4).toString("hex")}`,
        }).toString(),
      }),
    forwardInteraction: (
      { team_id, channel_id, user_id, action_id, value }: ForwardInteractionBody,
      fakeSlackOrigin: string,
    ) =>
      postSigned({
        path: "/connect/slack/interactions",
        contentType: "application/x-www-form-urlencoded",
        body: new URLSearchParams({
          payload: JSON.stringify({
            type: "block_actions",
            api_app_id: FAKE_CONNECT_APP_ID,
            team: { id: team_id },
            user: { id: user_id, team_id },
            channel: { id: channel_id },
            response_url: `${fakeSlackOrigin}/__e2e/connect/responses`,
            actions: [{ action_id, value, type: "button" }],
          }),
        }).toString(),
      }),
    recordResponse: (url: string, body: string) => {
      responses.push({ url, body: parseResponseBody(body) });

      return { ok: true };
    },
    responses: () => responses,
  };
};
