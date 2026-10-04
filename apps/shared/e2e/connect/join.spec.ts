import { expect, type Page, test } from "@playwright/test";
import { CONNECT_JOIN_PATH, connectJoinPath } from "@reintersect/effect/schema/permalinkUrls";
import {
  JOIN_CIRCLE_EMOJI,
  JOIN_CIRCLE_NAME,
  JOIN_CONSUMED_TOKEN,
  JOIN_EXPIRED_TOKEN,
  JOIN_OPEN_TOKEN,
  JOIN_UNKNOWN_TOKEN,
} from "$e2e/fixtures/connectJoinData";

const INVITE_API_PATH = /\/connect\/invite\//u;

const meta = (page: Page, property: string) => page.locator(`meta[property="${property}"]`);

const ogCardPath = (token: string) => new RegExp(`${connectJoinPath(token)}/og\\.png$`, "u");

test.describe("Connect invite landing", () => {
  test.describe("without JavaScript", () => {
    test.use({ javaScriptEnabled: false });

    test("the server renders the invite sentence, both paths and the invite card", async ({
      page,
    }) => {
      const response = await page.goto(connectJoinPath(JOIN_OPEN_TOKEN));
      const landing = page.getByTestId("connect-join-page");

      expect(response?.status()).toBe(200);
      expect(response?.headers()).toMatchObject({
        "cache-control": "private, no-store",
        "x-robots-tag": "noindex, nofollow, noarchive",
        "referrer-policy": "no-referrer",
      });
      await expect(page).toHaveTitle("Invite from Reintersect | Reintersect");
      await expect(landing.getByRole("heading", { level: 1 })).toContainText(
        `invited you to connect with their ${JOIN_CIRCLE_EMOJI} ${JOIN_CIRCLE_NAME} circle.`,
      );
      await expect(landing.getByTestId("connect-join-add-to-slack")).toBeVisible();
      await expect(landing.getByTestId("connect-join-use-reintersect")).toHaveAttribute(
        "href",
        new RegExp(`${connectJoinPath(JOIN_OPEN_TOKEN)}/reintersect\\?from=landing$`, "u"),
      );
      await expect(meta(page, "og:title")).toHaveAttribute("content", "Invite from Reintersect");
      await expect(meta(page, "og:description")).toHaveAttribute(
        "content",
        `Bruno St John from Reintersect invited you to connect with their ${JOIN_CIRCLE_EMOJI} ${JOIN_CIRCLE_NAME} circle.`,
      );
      await expect(meta(page, "og:image")).toHaveAttribute("content", ogCardPath(JOIN_OPEN_TOKEN));
    });

    test("an expired invite answers 410 and unfurls as the expired card", async ({ page }) => {
      const response = await page.goto(connectJoinPath(JOIN_EXPIRED_TOKEN));

      expect(response?.status()).toBe(410);
      expect(response?.headers()["cache-control"]).toBe("private, no-store");
      await expect(page.getByTestId("connect-join-invalid")).toContainText(
        "This invite has expired",
      );
      await expect(meta(page, "og:title")).toHaveAttribute("content", "This invite has expired");
      await expect(meta(page, "og:image")).toHaveAttribute(
        "content",
        ogCardPath(JOIN_EXPIRED_TOKEN),
      );
      await expect(meta(page, "og:description")).not.toHaveAttribute("content", /Bruno/u);
    });

    test("a used invite answers 410", async ({ page }) => {
      const response = await page.goto(connectJoinPath(JOIN_CONSUMED_TOKEN));

      expect(response?.status()).toBe(410);
      await expect(page.getByTestId("connect-join-invalid")).toContainText(
        "This invite was already used",
      );
    });

    test("an unknown token answers 404 without naming anyone", async ({ page }) => {
      const response = await page.goto(connectJoinPath(JOIN_UNKNOWN_TOKEN));
      const invalid = page.getByTestId("connect-join-invalid");

      expect(response?.status()).toBe(404);
      await expect(invalid).toContainText("This invite link doesn't work");
      await expect(invalid).not.toContainText("Reintersect");
    });

    test("a token with characters no invite has still gets the invite's 404 page", async ({
      page,
    }) => {
      const response = await page.goto(`${connectJoinPath(JOIN_OPEN_TOKEN)}.`);

      expect(response?.status()).toBe(404);
      await expect(page.getByTestId("connect-join-invalid")).toContainText(
        "This invite link doesn't work",
      );
    });

    test("the Slack outcome the backend redirects with shows above the columns", async ({
      page,
    }) => {
      await page.goto(`${connectJoinPath(JOIN_OPEN_TOKEN)}?slack=denied`);

      await expect(page.getByTestId("connect-join-page").getByRole("status")).toContainText(
        "Slack didn't finish adding Reintersect Connect",
      );
    });

    test("a Slack install that timed out lands on the join page without a token", async ({
      page,
    }) => {
      const response = await page.goto(`${CONNECT_JOIN_PATH}?slack=expired`);

      expect(response?.status()).toBe(200);
      await expect(page.getByTestId("connect-join-invalid")).toContainText(
        "The Slack install timed out",
      );
    });
  });

  test("hydration reads the server's response instead of asking the backend again", async ({
    page,
  }) => {
    const requested: string[] = [];

    page.on("request", (request) => {
      if (INVITE_API_PATH.test(new URL(request.url()).pathname)) requested.push(request.url());
    });

    await page.goto(connectJoinPath(JOIN_OPEN_TOKEN), { waitUntil: "networkidle" });
    await expect(page.getByTestId("connect-join-add-to-slack")).toBeEnabled();

    expect(requested).toEqual([]);
  });
});
