import { randomUUID } from "node:crypto";
import { expect, type Page, test } from "@playwright/test";
import {
  connectConversationPath,
  connectReplyPath,
  connectViewPath,
} from "@reintersect/effect/schema/permalinkUrls";
import {
  CONNECT_CIRCLE_NAME,
  CONNECT_CONNECTION_ID,
  CONNECT_CONVERSATION_COUNT,
  CONNECT_ENDED_CONNECTION_ID,
  CONNECT_ENDED_KEY,
  CONNECT_ENDED_POST_TITLE,
  CONNECT_ENDED_VIEWER_TOKEN,
  CONNECT_INTERNAL_REPLY_TEXT,
  CONNECT_KEY,
  CONNECT_PERMALINK_REPLY,
  CONNECT_ROTATED_KEY,
  CONNECT_THREAD_BODY,
  CONNECT_THREAD_ID,
  CONNECT_THREAD_TITLE,
  CONNECT_VIEWER_NAME,
  CONNECT_VIEWER_TOKEN,
  connectConversationTitle,
  connectReplyId,
  connectReplyText,
} from "$e2e/fixtures/connectData";
import { seedConnectViewerSession } from "$e2e/fixtures/connectSeed";
import { connectViewerCookie, connectViewerCookieName } from "$e2e/fixtures/connectViewerCookie";

const VIEW = { connectionId: CONNECT_CONNECTION_ID, key: CONNECT_KEY };

const ROTATED_VIEW = { ...VIEW, key: CONNECT_ROTATED_KEY };

const THREAD = { ...VIEW, postId: CONNECT_THREAD_ID };

const ENDED_VIEW = { connectionId: CONNECT_ENDED_CONNECTION_ID, key: CONNECT_ENDED_KEY };

const CTA_NAME = "Bring your team to Reintersect";

const startForm = (page: Page) =>
  page.locator("form", { has: page.getByRole("button", { name: CTA_NAME }) });

const VIEWER_API_PATH = /^\/connect\/[^/]+\/[^/]+\/api\//u;

const BACKEND_VIEW_PATH = /\/connect\/view\//u;

const OPENED_PATH = /^\/connect\/[^/]+\/[^/]+\/api\/opened$/u;

const OLDER_PAGE_REQUEST = /\/connect\/[^/]+\/[^/]+\/api\/conversations\?(?:.*&)?cursor=/u;

const ogImage = (page: Page) => page.locator('meta[property="og:image"]');

const viewerRequests = (page: Page) => {
  const requested: string[] = [];

  page.on("request", (request) => {
    const { pathname } = new URL(request.url());

    if (BACKEND_VIEW_PATH.test(pathname)) requested.push(request.url());
    if (VIEWER_API_PATH.test(pathname) && !OPENED_PATH.test(pathname)) {
      requested.push(request.url());
    }
  });

  return requested;
};

const openedViews = (page: Page) => {
  const opened: unknown[] = [];

  page.on("request", (request) => {
    if (request.method() === "POST" && OPENED_PATH.test(new URL(request.url()).pathname)) {
      opened.push(request.postDataJSON());
    }
  });

  return opened;
};

test.describe("Connect read-only viewer", () => {
  test.beforeEach(async ({ context, baseURL }) => {
    await context.addCookies([
      connectViewerCookie({
        baseURL,
        connectionId: CONNECT_CONNECTION_ID,
        token: CONNECT_VIEWER_TOKEN,
      }),
      connectViewerCookie({
        baseURL,
        connectionId: CONNECT_ENDED_CONNECTION_ID,
        token: CONNECT_ENDED_VIEWER_TOKEN,
      }),
    ]);
  });

  test.describe("without JavaScript", () => {
    test.use({ javaScriptEnabled: false });

    test("the server renders the circle's newest conversations", async ({ page }) => {
      const response = await page.goto(connectViewPath(VIEW));
      const index = page.getByTestId("connect-viewer-index");

      expect(response?.status()).toBe(200);
      expect(response?.headers()).toMatchObject({
        "cache-control": "private, no-store",
        "x-robots-tag": "noindex, nofollow, noarchive",
        "referrer-policy": "same-origin",
      });
      await expect(page).toHaveTitle(CONNECT_CIRCLE_NAME);
      await expect(page.getByTestId("connect-viewer-scroller")).toHaveAttribute(
        "data-sveltekit-preload-data",
        "tap",
      );
      await expect(index).toContainText(CONNECT_THREAD_TITLE);
      await expect(index).toContainText(connectConversationTitle(CONNECT_CONVERSATION_COUNT));
      await expect(ogImage(page)).toHaveAttribute(
        "content",
        new RegExp(`${connectViewPath(VIEW)}/og\\.png$`, "u"),
      );
      await expect(startForm(page)).toHaveAttribute("action", `${connectViewPath(VIEW)}?/start`);
      await expect(startForm(page)).toHaveAttribute("method", "POST");
      await expect(page.getByTestId("connect-viewer-conversion-banner")).toBeVisible();
    });

    test("the server renders the conversation's shared replies and never an internal one", async ({
      page,
    }) => {
      const response = await page.goto(connectConversationPath(THREAD));
      const conversation = page.getByTestId("connect-viewer-conversation");

      expect(response?.status()).toBe(200);
      await expect(page).toHaveTitle(CONNECT_THREAD_TITLE);
      await expect(conversation).toContainText(CONNECT_THREAD_BODY);
      await expect(conversation).toContainText(connectReplyText(1));
      await expect(conversation).not.toContainText(CONNECT_INTERNAL_REPLY_TEXT);
      await expect(startForm(page)).toHaveAttribute("action", `${connectViewPath(VIEW)}?/start`);
      await expect(startForm(page)).toHaveAttribute("method", "POST");
    });

    test("a reply permalink lands on the reply before any script runs", async ({ page }) => {
      const replyId = connectReplyId(CONNECT_PERMALINK_REPLY);

      await page.goto(connectReplyPath({ ...THREAD, replyId }));

      const reply = page.locator(`[id="reply-${replyId}"]`);

      await expect(reply).toContainText(connectReplyText(CONNECT_PERMALINK_REPLY));
      await expect(reply).toBeInViewport();
      await expect(ogImage(page)).toHaveAttribute(
        "content",
        new RegExp(`/c/${CONNECT_THREAD_ID}/og\\.png\\?reply=${replyId}$`, "u"),
      );
    });
  });

  test("hydration reads the server's responses instead of asking the backend again", async ({
    page,
  }) => {
    const requested = viewerRequests(page);
    const opened = openedViews(page);

    await page.goto(connectViewPath(VIEW), { waitUntil: "networkidle" });
    await expect(page.getByTestId("connect-viewer-index")).toContainText(CONNECT_THREAD_TITLE);

    expect(requested).toEqual([]);
    expect(opened).toEqual([{ kind: "circle" }]);
  });

  test("each page view records one open, and a card's title opens its conversation", async ({
    page,
  }) => {
    const opened = openedViews(page);

    await page.goto(connectViewPath(VIEW), { waitUntil: "networkidle" });
    await page
      .getByTestId("connect-viewer-index")
      .getByRole("link", { name: CONNECT_THREAD_TITLE, exact: true })
      .click();

    await expect(page).toHaveURL(new RegExp(`${connectConversationPath(THREAD)}$`, "u"));
    await expect(page.getByTestId("connect-viewer-conversation")).toContainText(
      CONNECT_THREAD_BODY,
    );
    await expect
      .poll(() => opened)
      .toEqual([{ kind: "circle" }, { kind: "conversation", postId: CONNECT_THREAD_ID }]);
  });

  test("a reply permalink keeps the reply in view once the list takes over", async ({ page }) => {
    const replyId = connectReplyId(CONNECT_PERMALINK_REPLY);

    await page.goto(connectReplyPath({ ...THREAD, replyId }), { waitUntil: "networkidle" });

    const reply = page.locator(`[id="reply-${replyId}"]`);

    await expect(reply).toBeInViewport();
    await expect(reply).toContainText(connectReplyText(CONNECT_PERMALINK_REPLY));
  });

  test("scrolling to the end loads older conversations", async ({ page }) => {
    const oldest = connectConversationTitle(1);
    const index = page.getByTestId("connect-viewer-index");
    const scroller = page.getByTestId("connect-viewer-scroller");

    await page.goto(connectViewPath(VIEW), { waitUntil: "networkidle" });
    await expect(index).toContainText(CONNECT_THREAD_TITLE);
    await expect(index).not.toContainText(oldest);

    const olderPage = page.waitForRequest((request) => OLDER_PAGE_REQUEST.test(request.url()));

    await expect(async () => {
      await scroller.evaluate((element) => element.scrollTo({ top: element.scrollHeight }));
      await expect(index.getByText(oldest, { exact: true })).toBeVisible({ timeout: 2000 });
    }).toPass({ intervals: [250, 500, 1000], timeout: 30_000 });
    await olderPage;
  });

  test("a rotated key answers 404 with the dead-link page", async ({ page }) => {
    const response = await page.goto(connectViewPath(ROTATED_VIEW));

    expect(response?.status()).toBe(404);
    expect(response?.headers()["cache-control"]).toBe("private, no-store");
    await expect(page.getByTestId("connect-viewer-invalid")).toBeVisible();
    await expect(page.getByTestId("connect-viewer-index")).toHaveCount(0);
    await expect(ogImage(page)).toHaveAttribute(
      "content",
      new RegExp(`${connectViewPath(ROTATED_VIEW)}/og\\.png$`, "u"),
    );

    const conversation = await page.goto(
      connectConversationPath({ ...ROTATED_VIEW, postId: CONNECT_THREAD_ID }),
    );

    expect(conversation?.status()).toBe(404);
    await expect(page.getByTestId("connect-viewer-invalid")).toBeVisible();
  });

  test("an ended connection stays readable as an archive, without the call to action", async ({
    page,
  }) => {
    const response = await page.goto(connectViewPath(ENDED_VIEW));

    expect(response?.status()).toBe(200);
    await expect(page.getByTestId("connect-viewer-disconnected")).toBeVisible();
    await expect(page.getByTestId("connect-viewer-index")).toContainText(CONNECT_ENDED_POST_TITLE);
    await expect(page.getByRole("button", { name: CTA_NAME })).toHaveCount(0);
  });

  test("a conversation the link doesn't share answers 404", async ({ page }) => {
    const response = await page.goto(
      connectConversationPath({ ...VIEW, postId: "e2e-share-connect-unshared" }),
    );

    expect(response?.status()).toBe(404);
    await expect(page.getByText("This conversation isn't shared here.")).toBeVisible();
  });

  test("a malformed link answers 404 with the dead-link page, before reaching the backend", async ({
    page,
  }) => {
    const requested = viewerRequests(page);
    const response = await page.goto(`/connect/${CONNECT_CONNECTION_ID}/not.a.key`);

    expect(response?.status()).toBe(404);
    await expect(page.getByTestId("connect-viewer-invalid")).toBeVisible();
    await expect(page.getByTestId("connect-viewer")).toHaveCount(0);
    expect(requested).toEqual([]);
  });
});

test.describe("Connect viewer sign-out", () => {
  test("signing out ends the session and leaves the reader at the gate", async ({
    page,
    context,
    baseURL,
  }) => {
    const token = `e2e-sign-out-${randomUUID()}`;

    await seedConnectViewerSession({ connectionId: CONNECT_CONNECTION_ID, token });
    await context.addCookies([
      connectViewerCookie({ baseURL, connectionId: CONNECT_CONNECTION_ID, token }),
    ]);
    await page.goto(connectViewPath(VIEW), { waitUntil: "networkidle" });

    const account = page.getByTestId("connect-viewer-account");

    await expect(account).toContainText(`Signed in as ${CONNECT_VIEWER_NAME}`);
    await account.getByRole("button", { name: "Sign out" }).click();

    await expect(page).toHaveURL(new RegExp(`${connectViewPath(VIEW)}$`, "u"));
    await expect(page.getByTestId("connect-viewer-gate")).toBeVisible();
    await expect(page.getByTestId("connect-viewer-index")).toHaveCount(0);
    expect(
      (await context.cookies()).filter(
        ({ name }) => name === connectViewerCookieName(CONNECT_CONNECTION_ID),
      ),
    ).toEqual([]);

    await context.addCookies([
      connectViewerCookie({ baseURL, connectionId: CONNECT_CONNECTION_ID, token }),
    ]);
    await page.goto(connectViewPath(VIEW));

    await expect(page.getByTestId("connect-viewer-gate")).toBeVisible();
  });
});
