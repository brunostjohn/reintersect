import { expect, type Page, test } from "@playwright/test";
import { connectConversationPath, connectViewPath } from "@reintersect/effect/schema/permalinkUrls";
import {
  CONNECT_CIRCLE_NAME,
  CONNECT_CONNECTION_ID,
  CONNECT_ENDED_CONNECTION_ID,
  CONNECT_ENDED_KEY,
  CONNECT_ENDED_POST_TITLE,
  CONNECT_HOST_WORKSPACE_NAME,
  CONNECT_KEY,
  CONNECT_ROTATED_KEY,
  CONNECT_THREAD_ID,
  CONNECT_THREAD_TITLE,
} from "$e2e/fixtures/connectData";
import { connectViewerCookie } from "$e2e/fixtures/connectViewerCookie";

const VIEW = { connectionId: CONNECT_CONNECTION_ID, key: CONNECT_KEY };

const THREAD = { ...VIEW, postId: CONNECT_THREAD_ID };

const ENDED_VIEW = { connectionId: CONNECT_ENDED_CONNECTION_ID, key: CONNECT_ENDED_KEY };

const ROTATED_VIEW = { ...VIEW, key: CONNECT_ROTATED_KEY };

const SIGN_IN_NAME = "Sign in with Slack";

const authPath = (search: Record<string, string>) =>
  `${connectViewPath(VIEW)}/auth?${new URLSearchParams(search)}`;

const meta = (page: Page, property: string) => page.locator(`meta[property="${property}"]`);

const gate = (page: Page) => page.getByTestId("connect-viewer-gate");

const signInReturn = async (page: Page) => {
  const href = await gate(page).getByTestId("connect-viewer-gate-sign-in").getAttribute("href");
  const url = new URL(href ?? "", page.url());

  return { pathname: url.pathname, returnTo: url.searchParams.get("return") };
};

test.describe("Connect viewer sign-in gate", () => {
  test.describe("without JavaScript", () => {
    test.use({ javaScriptEnabled: false });

    test("a link without a session renders the gate and nothing the link shares", async ({
      page,
    }) => {
      const response = await page.goto(connectViewPath(VIEW));
      const html = (await response?.text()) ?? "";

      expect(response?.status()).toBe(200);
      expect(response?.headers()).toMatchObject({
        "cache-control": "private, no-store",
        "x-robots-tag": "noindex, nofollow, noarchive",
      });
      await expect(gate(page)).toHaveAttribute("data-gate-state", "signIn");
      await expect(gate(page).getByRole("link", { name: SIGN_IN_NAME })).toBeVisible();
      await expect(gate(page).getByRole("link", { name: "Open in Reintersect" })).toHaveAttribute(
        "data-testid",
        "connect-viewer-gate-open-app",
      );
      await expect(page.getByTestId("connect-viewer-index")).toHaveCount(0);
      expect(html).not.toContain(CONNECT_CIRCLE_NAME);
      expect(html).not.toContain(CONNECT_THREAD_TITLE);
      expect(await signInReturn(page)).toEqual({
        pathname: `${connectViewPath(VIEW)}/auth/begin`,
        returnTo: connectViewPath(VIEW),
      });
    });

    test("the gate unfurls as the generic card for the host", async ({ page }) => {
      await page.goto(connectViewPath(VIEW));

      await expect(meta(page, "og:title")).toHaveAttribute(
        "content",
        `Shared by ${CONNECT_HOST_WORKSPACE_NAME} on Reintersect`,
      );
      await expect(meta(page, "og:description")).toHaveAttribute(
        "content",
        "Sign in with Slack to view",
      );
      await expect(meta(page, "og:image")).toHaveAttribute(
        "content",
        new RegExp(`${connectViewPath(VIEW)}/og\\.png$`, "u"),
      );
    });

    test("a conversation link sends the reader back to that conversation after sign-in", async ({
      page,
    }) => {
      const response = await page.goto(connectConversationPath(THREAD));
      const html = (await response?.text()) ?? "";

      expect(response?.status()).toBe(200);
      await expect(gate(page)).toHaveAttribute("data-gate-state", "signIn");
      await expect(page.getByTestId("connect-viewer-conversation")).toHaveCount(0);
      expect(html).not.toContain(CONNECT_THREAD_TITLE);
      expect((await signInReturn(page)).returnTo).toBe(connectConversationPath(THREAD));
    });

    test("an ended connection still offers sign-in to read the archive", async ({ page }) => {
      const response = await page.goto(connectViewPath(ENDED_VIEW));

      expect(response?.status()).toBe(200);
      await expect(gate(page).getByTestId("connect-viewer-gate-ended")).toBeVisible();
      await expect(gate(page).getByRole("link", { name: SIGN_IN_NAME })).toBeVisible();
      expect((await response?.text()) ?? "").not.toContain(CONNECT_ENDED_POST_TITLE);
    });

    test("a rotated key answers 404 before any session is asked for", async ({ page }) => {
      const response = await page.goto(connectViewPath(ROTATED_VIEW));

      expect(response?.status()).toBe(404);
      await expect(page.getByTestId("connect-viewer-invalid")).toBeVisible();
      await expect(gate(page)).toHaveCount(0);
    });
  });

  test("a cookie whose session the backend doesn't know still gets the gate", async ({
    page,
    context,
    baseURL,
  }) => {
    await context.addCookies([
      connectViewerCookie({
        baseURL,
        connectionId: CONNECT_CONNECTION_ID,
        token: "e2e-share-connect-unknown-viewer-token",
      }),
    ]);

    const response = await page.goto(connectViewPath(VIEW));

    expect(response?.status()).toBe(200);
    await expect(gate(page)).toHaveAttribute("data-gate-state", "signIn");
    await expect(page.getByTestId("connect-viewer-index")).toHaveCount(0);
  });

  test.describe("after the provider sends the reader back", () => {
    test("someone outside the channel sees who they signed in as", async ({
      page,
      context,
      baseURL,
    }) => {
      await context.addCookies([
        {
          name: `rc_view_as_${CONNECT_CONNECTION_ID}`,
          value: encodeURIComponent("Ada Lovelace"),
          domain: new URL(baseURL ?? "").hostname,
          path: `/connect/${CONNECT_CONNECTION_ID}`,
          httpOnly: true,
          secure: false,
          sameSite: "Lax",
        },
      ]);
      await page.goto(authPath({ gate: "not_member", as: "Mallory" }));

      await expect(gate(page)).toHaveAttribute("data-gate-state", "notMember");
      await expect(gate(page).getByRole("heading", { level: 1 })).toHaveText(
        "Ada Lovelace isn't in this channel",
      );
      await expect(gate(page).getByRole("link", { name: "Use another account" })).toBeVisible();
    });

    test("a roster still syncing asks the reader to come back shortly", async ({ page }) => {
      await page.goto(authPath({ gate: "pending" }));

      await expect(gate(page)).toHaveAttribute("data-gate-state", "pending");
      await expect(gate(page).getByRole("heading", { level: 1 })).toHaveText(
        "Still checking who's in the channel",
      );
    });

    test("a refused sign-in offers another try", async ({ page }) => {
      await page.goto(authPath({ gate: "failed" }));

      await expect(gate(page)).toHaveAttribute("data-gate-state", "failed");
      await expect(gate(page).getByRole("heading", { level: 1 })).toHaveText(
        "Couldn't sign you in",
      );
      await expect(gate(page).getByTestId("connect-viewer-gate-sign-in")).toBeVisible();
    });

    test("a handoff the backend doesn't recognise fails without signing anyone in", async ({
      page,
      context,
    }) => {
      await page.goto(authPath({ handoff: "e2e-share-connect-unknown-handoff" }));

      await expect(gate(page)).toHaveAttribute("data-gate-state", "failed");
      expect((await context.cookies()).filter(({ name }) => name.startsWith("rc_view_"))).toEqual(
        [],
      );
    });
  });
});
