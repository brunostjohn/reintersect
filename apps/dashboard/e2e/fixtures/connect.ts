import type {
  FakeConnectInstallInfo,
  FakeConnectMessage,
  FakeConnectReaction,
} from "$e2e/fakeSlack/bot";
import { type APIRequest, type APIRequestContext, expect, type Page } from "@playwright/test";
import { FAKE_CONNECT_CHANNEL_NAME } from "$e2e/fakeSlack/bot";
import { createAuthenticatedSession, signOutAuthenticatedSession } from "$e2e/fixtures/authSession";
import { createTestUser, createTestWorkspace } from "$e2e/fixtures/db";
import { shortId } from "$e2e/fixtures/shortId";
import { fillEditor } from "$e2e/fixtures/tiptap";

export const CONNECT_DELIVERY_TIMEOUT = 30_000;

const E2E_BACKEND_URL = `http://127.0.0.1:${process.env.STACK_E2E_BACKEND_PORT ?? "3007"}`;

const INBOUND_TS_OFFSET = 900_000;

const inboundClock = { sequence: 0 };

const fakeSlackUrl = (path: string) => `${process.env.SLACK_API_BASE_URL}${path}`;

export const openConnectionsPage = async (page: Page, slug: string) => {
  const heading = page.getByRole("heading", { name: "Connections", level: 1 });

  await expect(async () => {
    await page.goto(`/settings/circle/${slug}/connections`, { waitUntil: "load" });
    await expect(heading).toBeVisible({ timeout: 12_000 });
  }).toPass({ intervals: [500, 1000], timeout: 30_000 });
};

export const inviteTokenOf = (inviteUrl: string) =>
  decodeURIComponent(new URL(inviteUrl).pathname.split("/").at(-1) ?? "");

interface CreateConnectionOptions {
  readonly page: Page;
  readonly slug: string;
}

export const createConnectionThroughUi = async ({ page, slug }: CreateConnectionOptions) => {
  await openConnectionsPage(page, slug);
  await page.getByRole("button", { name: "Connect a workspace or channel" }).click();

  const dialog = page.getByRole("dialog");

  await expect(dialog.getByRole("heading", { name: "Connect this circle" })).toBeVisible();
  await expect(dialog.getByText("Last 30 days", { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Create invite link" }).click();

  const inviteCode = dialog.getByTestId("connect-invite-url");

  await expect(inviteCode).toHaveText(/\/connect\/join\/\S+/, { timeout: 15_000 });

  const inviteUrl = (await inviteCode.innerText()).trim();

  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(dialog).toBeHidden();

  return { inviteUrl, inviteToken: inviteTokenOf(inviteUrl) };
};

interface SlackInstallChannel {
  readonly id: string;
  readonly name: string;
}

interface InstallSlackPeerOptions {
  readonly request: APIRequestContext;
  readonly inviteToken: string;
}

export const beginSlackInstall = async ({ request, inviteToken }: InstallSlackPeerOptions) => {
  const begin = await request.post(`${E2E_BACKEND_URL}/connect/slack/install/begin`, {
    data: { token: inviteToken },
  });

  await expect(begin).toBeOK();

  const { authorizeUrl } = (await begin.json()) as { authorizeUrl: string };

  return authorizeUrl;
};

export const installSlackPeer = async ({ request, inviteToken }: InstallSlackPeerOptions) => {
  const authorizeUrl = await beginSlackInstall({ request, inviteToken });
  const authorize = await request.get(authorizeUrl, { maxRedirects: 0 });

  expect(authorize.status()).toBe(302);

  const callback = await request.get(authorize.headers().location ?? "", { maxRedirects: 0 });

  expect(callback.status()).toBe(302);

  const nonce = new URL(callback.headers().location ?? "").searchParams.get("install") ?? "";

  expect(nonce).not.toBe("");

  const listed = await request.get(`${E2E_BACKEND_URL}/connect/slack/install/${nonce}/channels`);

  await expect(listed).toBeOK();

  const { channels } = (await listed.json()) as { channels: SlackInstallChannel[] };
  const general = channels.find(({ name }) => name === FAKE_CONNECT_CHANNEL_NAME);

  expect(general, "the fake Slack general channel is listed").toBeDefined();

  const channelId = general?.id ?? "";
  const chosen = await request.post(`${E2E_BACKEND_URL}/connect/slack/install/${nonce}/choose`, {
    data: { channelId },
  });

  await expect(chosen).toBeOK();

  const { readOnlyUrl } = (await chosen.json()) as { readOnlyUrl: string };

  return { channelId, readOnlyUrl, ...(await readFakeInstall(channelId)) };
};

export const readFakeInstall = async (channelId: string) => {
  const response = await fetch(
    fakeSlackUrl(`/__e2e/connect/install?channel=${encodeURIComponent(channelId)}`),
  );
  const install = (await response.json()) as FakeConnectInstallInfo | null;

  if (install === null) throw new Error(`The fake Slack has no install for ${channelId}`);

  return install;
};

export const readConnectMessages = async (channelId?: string) => {
  const query = channelId === undefined ? "" : `?channel=${encodeURIComponent(channelId)}`;
  const response = await fetch(fakeSlackUrl(`/__e2e/connect/messages${query}`));

  return (await response.json()) as FakeConnectMessage[];
};

export const readConnectReactions = async (channelId: string) => {
  const response = await fetch(
    fakeSlackUrl(`/__e2e/connect/reactions?channel=${encodeURIComponent(channelId)}`),
  );

  return (await response.json()) as FakeConnectReaction[];
};

const isAcknowledgementOf = (anchorTs: string) => (reaction: FakeConnectReaction) =>
  reaction.ts === anchorTs && reaction.name === "eyes";

export const messageMentions = (message: FakeConnectMessage, needle: string) =>
  `${message.text}\n${JSON.stringify(message.blocks ?? null)}`.includes(needle);

interface WaitForConnectMessageOptions {
  readonly channelId?: string;
  readonly description: string;
  readonly matches: (message: FakeConnectMessage) => boolean;
}

export const waitForConnectMessage = async ({
  channelId,
  description,
  matches,
}: WaitForConnectMessageOptions) => {
  await expect
    .poll(async () => (await readConnectMessages(channelId)).some(matches), {
      message: description,
      timeout: CONNECT_DELIVERY_TIMEOUT,
    })
    .toBe(true);

  const found = (await readConnectMessages(channelId)).find(matches);

  if (found === undefined) throw new Error(`Lost the fake Slack message: ${description}`);

  return found;
};

export const nextSlackTs = () => {
  inboundClock.sequence += 1;

  return `${Math.floor(Date.now() / 1000)}.${INBOUND_TS_OFFSET + (inboundClock.sequence % 100_000)}`;
};

interface SlackMessageEventOptions {
  readonly channelId: string;
  readonly user: string;
  readonly text: string;
  readonly ts: string;
  readonly threadTs?: string;
}

export const slackMessageEvent = ({
  channelId,
  user,
  text,
  ts,
  threadTs,
}: SlackMessageEventOptions) => ({
  type: "message",
  channel: channelId,
  channel_type: "channel",
  user,
  text,
  ts,
  event_ts: ts,
  ...(threadTs === undefined ? {} : { thread_ts: threadTs }),
});

interface SendSlackEventOptions {
  readonly teamId: string;
  readonly event: Record<string, unknown>;
}

export const sendSlackEvent = async ({ teamId, event }: SendSlackEventOptions) => {
  const response = await fetch(fakeSlackUrl("/__e2e/connect/events"), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ team_id: teamId, event }),
  });
  const forwarded = (await response.json()) as { status: number; body: unknown };

  expect(forwarded, "the backend accepted the signed Slack event").toEqual({
    status: 200,
    body: { status: "ok" },
  });
};

interface FindCircleConversationOptions {
  readonly page: Page;
  readonly slug: string;
  readonly text: string;
}

export const findCircleConversation = async ({
  page,
  slug,
  text,
}: FindCircleConversationOptions) => {
  await page.goto(`/circles/${slug}`, { waitUntil: "load" });

  const card = page
    .locator(`a[href*="/circles/${slug}/conversation/"]`)
    .filter({ hasText: text })
    .first();

  await expect(card, "the chat message opened a conversation in the circle").toBeVisible({
    timeout: CONNECT_DELIVERY_TIMEOUT,
  });

  const href = (await card.getAttribute("href")) ?? "";
  const postId = href.split("/conversation/").at(1)?.split(/[?#]/).at(0) ?? "";

  if (postId === "") throw new Error(`No conversation id on ${href}`);

  return decodeURIComponent(postId);
};

const locateReply = (page: Page, text: string) =>
  page.locator('[id^="reply-"]').filter({ hasText: text }).first();

interface ReplyInConversationOptions {
  readonly page: Page;
  readonly content: string;
  readonly internal?: boolean;
}

export const replyInConversation = async ({
  page,
  content,
  internal = false,
}: ReplyInConversationOptions) => {
  const composer = page.getByTestId("post-floating-composer");

  await fillEditor({ locator: composer, text: content });

  if (internal) {
    const toggle = composer.getByTestId("internalReplyToggle");

    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
  }

  const send = composer.getByTestId("sendReplyButton");

  await expect(send).toBeEnabled();
  await send.click();

  const reply = locateReply(page, content);

  await expect(reply).toBeVisible();

  return reply;
};

interface EditReplyOptions {
  readonly page: Page;
  readonly replyText: string;
  readonly suffix: string;
}

export const editReply = async ({ page, replyText, suffix }: EditReplyOptions) => {
  const card = locateReply(page, replyText);

  await card.hover();
  await card.getByRole("button", { name: "Edit", exact: true }).click();

  const editor = card.getByRole("textbox");

  await expect(editor).toBeVisible();
  await editor.click();
  await editor.press("End");
  await editor.pressSequentially(` ${suffix}`);
  await card.getByRole("button", { name: "Save" }).click();
  await expect(card.getByText(suffix)).toBeVisible({ timeout: 10_000 });
};

interface DisconnectPeerOptions {
  readonly page: Page;
  readonly slug: string;
  readonly peerName: string;
}

export const disconnectPeer = async ({ page, slug, peerName }: DisconnectPeerOptions) => {
  await openConnectionsPage(page, slug);

  const peers = page.getByRole("list", { name: "Connected workspaces and channels" });
  const row = peers.getByRole("listitem").filter({ hasText: peerName });

  await expect(row).toContainText("Active", { timeout: CONNECT_DELIVERY_TIMEOUT });
  await row.getByRole("button", { name: `Actions for ${peerName}` }).click();
  await page.getByRole("menuitem", { name: "Disconnect" }).click();

  const confirm = page.getByRole("alertdialog", { name: `Disconnect ${peerName}?` });

  await confirm.getByRole("button", { name: "Disconnect" }).click();
  await expect(confirm).toBeHidden();
  await expect(row).toContainText("Disconnected", { timeout: CONNECT_DELIVERY_TIMEOUT });
};

export const createPeerWorkspace = async (apiRequest: APIRequest) => {
  const runId = shortId();
  const workspace = await createTestWorkspace({
    name: `E2E Peer ${runId}`,
    slug: `e2e-peer-${runId}`.toLowerCase(),
  });
  const owner = await createTestUser({
    email: `e2e-peer-${runId}@reintersect.com`,
    firstName: "Petra",
    lastName: "Peer",
    organizationId: workspace.id,
    role: "owner",
  });
  const session = await createAuthenticatedSession({
    apiRequest,
    email: owner.email,
    expectedOrganizationId: workspace.id,
  });

  return {
    workspace: { id: workspace.id, name: workspace.name },
    owner: { memberId: owner.memberId, name: `${owner.firstName} ${owner.lastName}` },
    storageState: session.storageState,
    cleanup: async () => {
      await signOutAuthenticatedSession(session.requestContext);
      await owner.deleteUser();
      await workspace.deleteWorkspace();
    },
  };
};

interface StartSlackConversationOptions {
  readonly page: Page;
  readonly request: APIRequestContext;
  readonly slug: string;
  readonly text: string;
}

export const startSlackConversation = async ({
  page,
  request,
  slug,
  text,
}: StartSlackConversationOptions) => {
  const { inviteToken } = await createConnectionThroughUi({ page, slug });
  const slack = await installSlackPeer({ request, inviteToken });
  const anchorTs = nextSlackTs();

  await sendSlackEvent({
    teamId: slack.teamId,
    event: slackMessageEvent({ channelId: slack.channelId, user: "U_ADA", text, ts: anchorTs }),
  });

  await expect
    .poll(
      async () => (await readConnectReactions(slack.channelId)).some(isAcknowledgementOf(anchorTs)),
      {
        message: "the bot reacts with eyes to the Slack message that opened a conversation",
        timeout: CONNECT_DELIVERY_TIMEOUT,
      },
    )
    .toBe(true);

  return {
    slack,
    anchorTs,
    postId: await findCircleConversation({ page, slug, text }),
    readOnlyUrl: slack.readOnlyUrl,
  };
};
