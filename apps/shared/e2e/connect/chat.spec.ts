import { randomBytes } from "node:crypto";
import { expect, type Page, test } from "@playwright/test";
import {
  connectConversationPath,
  connectConversationsPath,
  connectMessagePath,
  connectViewPath,
} from "@reintersect/effect/schema/permalinkUrls";
import { fakeSlackUserCookie } from "$dashboard-e2e/fakeSlack/oidc";
import {
  CONNECT_CHAT_AGENT_TEXT,
  CONNECT_CHAT_CIRCLE_NAME,
  CONNECT_CHAT_CONNECTION_ID,
  CONNECT_CHAT_CONVERSATION_ID,
  CONNECT_CHAT_CONVERSATION_TITLE,
  CONNECT_CHAT_FILED_COUNT,
  CONNECT_CHAT_INTERNAL_ID,
  CONNECT_CHAT_INTERNAL_TEXT,
  CONNECT_CHAT_KEY,
  CONNECT_CHAT_LINKED_MESSAGE,
  CONNECT_CHAT_MESSAGE_COUNT,
  CONNECT_CHAT_VIEWER_TOKEN,
  connectChatFiledId,
  connectChatFiledText,
  connectChatMessageId,
  connectChatMessageText,
} from "$e2e/fixtures/connectChatData";
import { seedGatedConnection } from "$e2e/fixtures/connectGateSeed";
import { connectViewerCookie } from "$e2e/fixtures/connectViewerCookie";

const VIEW = { connectionId: CONNECT_CHAT_CONNECTION_ID, key: CONNECT_CHAT_KEY };

const CONVERSATION = { ...VIEW, postId: CONNECT_CHAT_CONVERSATION_ID };

const CHAT_READ_PATH = /^\/connect\/[^/]+\/[^/]+\/api\/chat$/u;

const messageRow = (page: Page, messageId: string) =>
  page.locator(`[data-testid="connect-viewer-chat-row"][data-message-id="${messageId}"]`);

const top = async (page: Page, messageId: string) => {
  const box = await messageRow(page, messageId).boundingBox();

  if (box === null) throw new Error(`The message ${messageId} is not on the page`);

  return box.y;
};

const chatReads = (page: Page) => {
  const statuses: number[] = [];

  page.on("response", (response) => {
    if (CHAT_READ_PATH.test(new URL(response.url()).pathname)) statuses.push(response.status());
  });

  return statuses;
};

test.describe("Connect viewer on a chat circle", () => {
  test.beforeEach(async ({ context, baseURL }) => {
    await context.addCookies([
      connectViewerCookie({
        baseURL,
        connectionId: CONNECT_CHAT_CONNECTION_ID,
        token: CONNECT_CHAT_VIEWER_TOKEN,
      }),
    ]);
  });

  test("opens on the newest messages, in order, and leaves out what stays home", async ({
    page,
  }) => {
    const newestLoose = connectChatMessageId(CONNECT_CHAT_MESSAGE_COUNT);
    const firstFiled = connectChatFiledId(1);
    const lastFiled = connectChatFiledId(CONNECT_CHAT_FILED_COUNT);

    const response = await page.goto(connectViewPath(VIEW), { waitUntil: "networkidle" });
    const chat = page.getByTestId("connect-viewer-chat");

    expect(response?.status()).toBe(200);
    await expect(page).toHaveTitle(CONNECT_CHAT_CIRCLE_NAME);
    await expect(chat).toBeVisible();
    await expect(page.getByTestId("connect-viewer-tab-chat")).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(messageRow(page, lastFiled)).toContainText(
      connectChatFiledText(CONNECT_CHAT_FILED_COUNT),
    );
    await expect(messageRow(page, lastFiled)).toBeInViewport();
    await expect(messageRow(page, newestLoose)).toContainText(
      connectChatMessageText(CONNECT_CHAT_MESSAGE_COUNT),
    );
    expect(await top(page, newestLoose)).toBeLessThan(await top(page, firstFiled));
    expect(await top(page, firstFiled)).toBeLessThan(await top(page, lastFiled));
    await expect(chat).not.toContainText(CONNECT_CHAT_INTERNAL_TEXT);
    await expect(chat).not.toContainText(CONNECT_CHAT_AGENT_TEXT);
    await expect(page.getByTestId("connect-viewer-index")).toHaveCount(0);
  });

  test("scrolling up loads older messages through the share app's own chat route", async ({
    page,
  }) => {
    const reads = chatReads(page);
    const oldest = connectChatMessageId(1);
    const scroller = page.getByTestId("connect-viewer-chat-scroller");

    await page.goto(connectViewPath(VIEW), { waitUntil: "networkidle" });
    await expect(messageRow(page, connectChatFiledId(CONNECT_CHAT_FILED_COUNT))).toBeVisible();
    await expect(messageRow(page, oldest)).toHaveCount(0);

    await expect(async () => {
      await scroller.evaluate((element) => element.scrollTo({ top: 0 }));
      await expect(messageRow(page, oldest)).toBeVisible({ timeout: 2000 });
    }).toPass({ intervals: [250, 500, 1000], timeout: 30_000 });

    await expect(messageRow(page, oldest)).toContainText(connectChatMessageText(1));
    expect(reads.length).toBeGreaterThan(0);
    expect(reads.every((status) => status === 200)).toBe(true);
  });

  test("a link to one message opens the chat on that message", async ({ page }) => {
    const messageId = connectChatMessageId(CONNECT_CHAT_LINKED_MESSAGE);

    const response = await page.goto(connectMessagePath({ ...VIEW, messageId }), {
      waitUntil: "networkidle",
    });
    const linked = messageRow(page, messageId);

    expect(response?.status()).toBe(200);
    await expect(linked).toContainText(connectChatMessageText(CONNECT_CHAT_LINKED_MESSAGE));
    await expect(linked).toBeInViewport();
    await expect(page.getByTestId("connect-viewer-chat-message-missing")).toHaveCount(0);
    await expect(
      messageRow(page, connectChatFiledId(CONNECT_CHAT_FILED_COUNT)),
      "the window is the linked message's, not the newest page",
    ).toHaveCount(0);
  });

  test("a link to a message that stays home says so and still shows the chat", async ({ page }) => {
    await page.goto(connectMessagePath({ ...VIEW, messageId: CONNECT_CHAT_INTERNAL_ID }), {
      waitUntil: "networkidle",
    });

    await expect(page.getByTestId("connect-viewer-chat-message-missing")).toBeVisible();
    await expect(page.getByTestId("connect-viewer-chat")).not.toContainText(
      CONNECT_CHAT_INTERNAL_TEXT,
    );
  });

  test("the conversation a message is filed in opens as its own page", async ({ page }) => {
    await page.goto(connectViewPath(VIEW), { waitUntil: "networkidle" });
    await messageRow(page, connectChatFiledId(1))
      .getByTestId("connect-viewer-chat-topic")
      .getByRole("link", { name: `Open the conversation ${CONNECT_CHAT_CONVERSATION_TITLE}` })
      .click();

    const conversation = page.getByTestId("connect-viewer-chat-conversation");

    await expect(page).toHaveURL(new RegExp(`${connectConversationPath(CONVERSATION)}$`, "u"));
    await expect(conversation.getByRole("heading", { level: 1 })).toHaveText(
      CONNECT_CHAT_CONVERSATION_TITLE,
    );
    await expect(conversation).toContainText(connectChatFiledText(1));
    await expect(conversation).toContainText(connectChatFiledText(CONNECT_CHAT_FILED_COUNT));
    await expect(conversation).not.toContainText(
      connectChatMessageText(CONNECT_CHAT_MESSAGE_COUNT),
    );
  });

  test("the conversations tab lists the conversation Reintersect derived", async ({ page }) => {
    await page.goto(connectViewPath(VIEW), { waitUntil: "networkidle" });
    await page.getByTestId("connect-viewer-tab-conversations").click();

    await expect(page).toHaveURL(new RegExp(`${connectConversationsPath(VIEW)}$`, "u"));
    await expect(page.getByTestId("connect-viewer-index")).toContainText(
      CONNECT_CHAT_CONVERSATION_TITLE,
    );
    await expect(page.getByTestId("connect-viewer-tab-conversations")).toHaveAttribute(
      "aria-current",
      "page",
    );
  });
});

test.describe("Connect viewer sign-in on a chat circle", () => {
  test("signing in from the conversations page lands back on it", async ({ page, context }) => {
    const priya = {
      userId: `U${randomBytes(4).toString("hex").toUpperCase()}`,
      teamId: "TLUMEN",
      name: "Priya Natarajan",
    };
    const connection = await seedGatedConnection({
      provider: "slack",
      roster: [{ externalUserId: priya.userId, displayName: priya.name }],
      kind: "chat",
    });

    try {
      await context.addCookies([fakeSlackUserCookie(priya)]);
      await page.goto(connectConversationsPath(connection.view));
      await page
        .getByTestId("connect-viewer-gate")
        .getByRole("link", { name: "Sign in with Slack" })
        .click();

      await expect(page).toHaveURL(
        new RegExp(`${connectConversationsPath(connection.view)}$`, "u"),
      );
      await expect(page.getByTestId("connect-viewer-index")).toContainText(connection.postTitle);
      await expect(page.getByTestId("connect-viewer-account")).toContainText(
        `Signed in as ${priya.name}`,
      );
    } finally {
      await connection.cleanup();
    }
  });
});
