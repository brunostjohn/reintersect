import type {
  FakeDiscordConnectGuild,
  FakeDiscordConnectMessage,
  FakeDiscordForumPostRequest,
  FakeDiscordPostRequest,
  FakeDiscordRedeliverRequest,
} from "$e2e/fakeDiscord/types";
import { type APIRequestContext, expect, type Page } from "@playwright/test";
import {
  createDiscordForumPost,
  createFakeDiscordGuild,
  FAKE_DISCORD_CONNECT_APP_ID,
  postAsDiscordUser,
  readDiscordGateway,
  readDiscordMessages,
  redeliverDiscordDispatch,
} from "$e2e/fakeDiscord/connectClient";
import {
  CONNECT_DELIVERY_TIMEOUT,
  createConnectionThroughUi,
  findCircleConversation,
} from "$e2e/fixtures/connect";
import { chatEventStored } from "$e2e/fixtures/discordConnectDb";
import { shortId } from "$e2e/fixtures/shortId";

const E2E_BACKEND_URL = `http://127.0.0.1:${process.env.STACK_E2E_BACKEND_PORT ?? "3007"}`;

const DISCORD_GATEWAY_READY_TIMEOUT = 180_000;

const REDELIVERY_INTERVALS = [1000, 2000, 4000];

export const DISCORD_EYES = "👀";

export const createDiscordGuild = () => createFakeDiscordGuild(`Discord Guild ${shortId()}`);

export const waitForDiscordGateway = () =>
  expect
    .poll(async () => (await readDiscordGateway()).liveSessions, {
      message: "the worker holds a live session on the fake Discord gateway",
      timeout: DISCORD_GATEWAY_READY_TIMEOUT,
    })
    .toBeGreaterThan(0);

interface BeginDiscordInstallOptions {
  readonly request: APIRequestContext;
  readonly inviteToken: string;
  readonly guildId: string;
}

export const beginDiscordInstall = async ({
  request,
  inviteToken,
  guildId,
}: BeginDiscordInstallOptions) => {
  const begin = await request.post(`${E2E_BACKEND_URL}/connect/discord/install/begin`, {
    data: { inviteToken },
  });

  await expect(begin).toBeOK();

  const authorizeUrl = new URL(((await begin.json()) as { authorizeUrl: string }).authorizeUrl);

  authorizeUrl.searchParams.set("guild_id", guildId);

  return authorizeUrl.toString();
};

const redirectOf = async (request: APIRequestContext, url: string) => {
  const response = await request.get(url, { maxRedirects: 0 });

  expect(response.status(), `${new URL(url).pathname} redirects`).toBe(302);

  return response.headers().location ?? "";
};

interface InstallDiscordPeerOptions {
  readonly request: APIRequestContext;
  readonly inviteToken: string;
  readonly guild: FakeDiscordConnectGuild;
  readonly channelId: string;
  readonly defaultTagId?: string;
}

export const installDiscordPeer = async ({
  request,
  inviteToken,
  guild,
  channelId,
  defaultTagId,
}: InstallDiscordPeerOptions) => {
  const authorizeUrl = await beginDiscordInstall({ request, inviteToken, guildId: guild.id });
  const picker = new URL(await redirectOf(request, await redirectOf(request, authorizeUrl)));
  const nonce = picker.searchParams.get("install") ?? "";

  expect(nonce, "the callback hands the picker an install nonce").not.toBe("");

  const chosen = await request.post(`${E2E_BACKEND_URL}/connect/discord/install/${nonce}/choose`, {
    data: defaultTagId === undefined ? { channelId } : { channelId, defaultTagId },
  });

  await expect(chosen).toBeOK();

  return (await chosen.json()) as { readonly readOnlyUrl: string; readonly channelName: string };
};

interface AwaitDiscordIngestOptions {
  readonly redelivery: FakeDiscordRedeliverRequest;
  readonly eventId: string;
}

const awaitDiscordIngest = async ({ redelivery, eventId }: AwaitDiscordIngestOptions) => {
  await expect(async () => {
    if (!(await chatEventStored(eventId))) await redeliverDiscordDispatch(redelivery);

    expect(await chatEventStored(eventId), `the worker stored ${eventId}`).toBe(true);
  }).toPass({ intervals: REDELIVERY_INTERVALS, timeout: CONNECT_DELIVERY_TIMEOUT });
};

export const postDiscordMessage = async (post: FakeDiscordPostRequest) => {
  const message = await postAsDiscordUser(post);

  await awaitDiscordIngest({
    redelivery: { type: "MESSAGE_CREATE", id: message.id },
    eventId: `d:create:${message.id}`,
  });

  return message;
};

export const postDiscordForumPost = async (post: FakeDiscordForumPostRequest) => {
  const created = await createDiscordForumPost(post);

  await awaitDiscordIngest({
    redelivery: { type: "THREAD_CREATE", id: created.threadId },
    eventId: `d:thread_create:${created.threadId}`,
  });
  await awaitDiscordIngest({
    redelivery: { type: "MESSAGE_CREATE", id: created.messageId },
    eventId: `d:create:${created.messageId}`,
  });

  return created;
};

interface UntilGatewayEffectOptions {
  readonly redelivery: FakeDiscordRedeliverRequest;
  readonly settled: () => Promise<void>;
}

export const untilGatewayEffect = async ({ redelivery, settled }: UntilGatewayEffectOptions) => {
  await expect(async () => {
    await redeliverDiscordDispatch(redelivery);
    await settled();
  }).toPass({ intervals: REDELIVERY_INTERVALS, timeout: CONNECT_DELIVERY_TIMEOUT });
};

interface WaitForDiscordMessageOptions {
  readonly channelId: string;
  readonly description: string;
  readonly matches: (message: FakeDiscordConnectMessage) => boolean;
}

export const waitForDiscordMessage = async ({
  channelId,
  description,
  matches,
}: WaitForDiscordMessageOptions) => {
  await expect
    .poll(async () => (await readDiscordMessages(channelId)).some(matches), {
      message: description,
      timeout: CONNECT_DELIVERY_TIMEOUT,
    })
    .toBe(true);

  const found = (await readDiscordMessages(channelId)).find(matches);

  if (found === undefined) throw new Error(`Lost the fake Discord message: ${description}`);

  return found;
};

export const isMirroredAs = (username: string) => (message: FakeDiscordConnectMessage) =>
  message.webhookUsername === username;

export const hasBotReaction = (message: FakeDiscordConnectMessage, emoji: string) =>
  message.reactions.some(
    (reaction) =>
      reaction.emoji === emoji && reaction.userIds.includes(FAKE_DISCORD_CONNECT_APP_ID),
  );

interface ConnectDiscordCircleOptions {
  readonly page: Page;
  readonly request: APIRequestContext;
  readonly slug: string;
  readonly channel?: "general" | "help";
}

export const connectDiscordCircle = async ({
  page,
  request,
  slug,
  channel = "general",
}: ConnectDiscordCircleOptions) => {
  await waitForDiscordGateway();

  const guild = await createDiscordGuild();
  const { inviteToken } = await createConnectionThroughUi({ page, slug });
  const installed = await installDiscordPeer({
    request,
    inviteToken,
    guild,
    channelId: guild.channels[channel],
    defaultTagId: channel === "help" ? guild.tags.bug : undefined,
  });

  return { guild, ...installed };
};

interface StartDiscordConversationOptions {
  readonly page: Page;
  readonly request: APIRequestContext;
  readonly slug: string;
  readonly text: string;
}

export const startDiscordConversation = async ({
  page,
  request,
  slug,
  text,
}: StartDiscordConversationOptions) => {
  const connected = await connectDiscordCircle({ page, request, slug });
  const { general } = connected.guild.channels;
  const anchor = await postDiscordMessage({
    as: connected.guild.people.ada.id,
    channelId: general,
    content: text,
  });

  await waitForDiscordMessage({
    channelId: general,
    description: "the bot reacts with eyes to the Discord message that opened a conversation",
    matches: (message) => message.id === anchor.id && hasBotReaction(message, DISCORD_EYES),
  });

  return { ...connected, anchor, postId: await findCircleConversation({ page, slug, text }) };
};

export const locateReply = (page: Page, text: string) =>
  page.locator('[id^="reply-"]').filter({ hasText: text }).first();
