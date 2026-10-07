import type {
  FakeDiscordConnectGuild,
  FakeDiscordConnectInteraction,
  FakeDiscordConnectInteractionResponse,
  FakeDiscordConnectMessage,
  FakeDiscordConnectPerson,
  FakeDiscordConnectThread,
  FakeDiscordForumPost,
  FakeDiscordForumPostRequest,
  FakeDiscordGatewayStatus,
  FakeDiscordInteractionSeed,
  FakeDiscordJoinRequest,
  FakeDiscordLeaveRequest,
  FakeDiscordPostRequest,
  FakeDiscordReactRequest,
  FakeDiscordRedeliverRequest,
  FakeDiscordUserRequest,
} from "./types";

export const FAKE_DISCORD_CONNECT_CONTROL_PREFIX = "/__e2e/discord/connect/";

export const FAKE_DISCORD_USER_COOKIE = "e2e_discord_user";

export const FAKE_DISCORD_GATEWAY_PATH = "/gateway";

export const FAKE_DISCORD_CONNECT_APP_ID = "900000000000000001";

export const FAKE_DISCORD_CONNECT_CLIENT_SECRET = "emulated-discord-connect-client-secret";

export const FAKE_DISCORD_CONNECT_BOT_TOKEN = "emulated-discord-connect-bot-token";

interface ControlRequestOptions {
  readonly name: string;
  readonly query?: Readonly<Record<string, string>>;
  readonly body?: unknown;
}

const controlUrl = ({ name, query = {} }: ControlRequestOptions) => {
  const base = process.env.DISCORD_API_BASE_URL;

  if (base === undefined) throw new Error("DISCORD_API_BASE_URL is not set for the fake Discord");

  const url = new URL(`${FAKE_DISCORD_CONNECT_CONTROL_PREFIX}${name}`, new URL(base).origin);

  url.search = new URLSearchParams(query).toString();

  return url;
};

const control = async <A>(options: ControlRequestOptions) => {
  const response = await fetch(
    controlUrl(options),
    options.body === undefined
      ? undefined
      : {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(options.body),
        },
  );
  const text = await response.text();

  if (!response.ok) throw new Error(`The fake Discord ${options.name} control failed: ${text}`);

  return JSON.parse(text) as A;
};

export const fakeDiscordGatewayUrl = (apiBaseUrl: string) => {
  const url = new URL(FAKE_DISCORD_GATEWAY_PATH, new URL(apiBaseUrl).origin);

  url.protocol = "ws:";

  return url.toString();
};

export const createFakeDiscordGuild = (name: string) =>
  control<FakeDiscordConnectGuild>({ name: "guilds", body: { name } });

export const createFakeDiscordUser = (user: FakeDiscordUserRequest) =>
  control<FakeDiscordConnectPerson>({ name: "users", body: user });

export const postAsDiscordUser = (post: FakeDiscordPostRequest) =>
  control<{ readonly id: string; readonly channelId: string }>({ name: "messages", body: post });

export const createDiscordForumPost = (post: FakeDiscordForumPostRequest) =>
  control<FakeDiscordForumPost>({ name: "forum-posts", body: post });

export const reactAsDiscordUser = (reaction: FakeDiscordReactRequest) =>
  control<null>({ name: "reactions", body: reaction });

export const joinDiscordGuild = (member: FakeDiscordJoinRequest) =>
  control<FakeDiscordConnectPerson>({ name: "members", body: member });

export const leaveDiscordGuild = (member: FakeDiscordLeaveRequest) =>
  control<null>({ name: "member-removals", body: member });

export const sendDiscordInteraction = (seed: FakeDiscordInteractionSeed) =>
  control<FakeDiscordConnectInteraction>({ name: "interactions", body: seed });

export const redeliverDiscordDispatch = (redelivery: FakeDiscordRedeliverRequest) =>
  control<{ readonly redelivered: boolean }>({ name: "redeliveries", body: redelivery });

export const readDiscordMessages = (channelId: string) =>
  control<ReadonlyArray<FakeDiscordConnectMessage>>({
    name: "messages",
    query: { channel: channelId },
  });

export const readDiscordThreads = (parentId: string) =>
  control<ReadonlyArray<FakeDiscordConnectThread>>({
    name: "threads",
    query: { parent: parentId },
  });

export const readDiscordInteractionResponses = (token: string) =>
  control<ReadonlyArray<FakeDiscordConnectInteractionResponse>>({
    name: "interaction-responses",
    query: { token },
  });

export const readDiscordGateway = () => control<FakeDiscordGatewayStatus>({ name: "gateway" });

export const fakeDiscordUserCookie = (userId: string) => ({
  name: FAKE_DISCORD_USER_COOKIE,
  value: userId,
  domain: "127.0.0.1",
  path: "/",
});
