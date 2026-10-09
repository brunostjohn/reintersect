import { expect, type Page, test } from "@playwright/test";
import connectCopy from "@reintersect/copy/messages/en/connect-viewer.json" with { type: "json" };
import viewerCopy from "@reintersect/copy/messages/en/public-links-viewer.json" with {
  type: "json",
};
import { publicLinkPath } from "@reintersect/effect/schema/permalinkUrls";
import {
  CITED_REPLY,
  CITED_TEXT,
  PUBLIC_CHAT_HEADING,
  PUBLIC_CHAT_LINK,
  PUBLIC_CHAT_PROMPT,
  PUBLIC_CHAT_STEP_TOTAL,
  PUBLIC_DECISION_LINK,
  PUBLIC_LINKS,
  PUBLIC_POST_LINK,
  STOPPED_LINK,
} from "$e2e/fixtures/publicLinkData";

const THEME_COLOR = "#09090b";

const OEMBED_RELATION = 'rel="alternate"; type="application/json+oembed"';

const OEMBED_LINK_TARGET = /<([^>]+)>; rel="alternate"; type="application\/json\+oembed"/u;

const OPEN_POPOVER = '[data-popover-content][data-state="open"]';

const interceptOpenBeacon = async (page: Page, token: string) => {
  const beacon = new RegExp(`/public-links/${token}/open$`, "u");

  await page.route(beacon, (route) => route.fulfill({ status: 204 }));

  return {
    sent: page.waitForRequest(
      (request) => request.method() === "POST" && beacon.test(request.url()),
    ),
  };
};

test.describe("server-rendered public link pages", () => {
  for (const link of PUBLIC_LINKS) {
    const path = publicLinkPath(link);

    test(`serves the ${link.kind} snapshot and keeps it out of search`, async ({ request }) => {
      const response = await request.get(path);
      const headers = response.headers();

      expect(response.status()).toBe(200);
      expect(headers["x-robots-tag"]).toContain("noindex");

      const html = await response.text();

      expect(html).toMatch(/<h1[\s>]/u);
      expect(html).toContain(link.heading);
      expect(html).toContain(link.text);
    });

    test(`advertises the ${link.kind} oEmbed in the Link header`, async ({ request }) => {
      const header = (await request.get(path)).headers().link ?? "";

      expect(header).toContain(OEMBED_RELATION);

      const [, target = ""] = OEMBED_LINK_TARGET.exec(header) ?? [];
      const oembed = new URL(target);

      expect(oembed.pathname).toBe("/oembed");
      expect(oembed.searchParams.get("url")).toMatch(new RegExp(`${path}$`, "u"));
    });
  }
});

test.describe("public link pages without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  for (const link of PUBLIC_LINKS) {
    const path = publicLinkPath(link);

    test(`shows the ${link.kind} heading and body before hydration`, async ({ page }) => {
      await page.goto(path);

      await expect(page.getByRole("heading", { level: 1 })).toHaveText(link.heading);
      await expect(page.getByText(link.text, { exact: true })).toBeVisible();
    });

    test(`describes the ${link.kind} with an embeddable player and no video`, async ({ page }) => {
      await page.goto(path);

      await expect(page.locator('meta[name="twitter:player"]')).toHaveAttribute(
        "content",
        new RegExp(`/embed${path}$`, "u"),
      );
      await expect(page.locator('meta[property^="og:video"]')).toHaveCount(0);

      const themeColors = await page
        .locator('meta[name="theme-color"]')
        .evaluateAll((tags) => tags.map((tag) => tag.getAttribute("content")));

      expect(themeColors).toEqual([THEME_COLOR]);
    });
  }
});

test.describe("public link page behaviour", () => {
  test("answers a stopped link with the missing page and a 404", async ({ page }) => {
    const response = await page.goto(publicLinkPath(STOPPED_LINK));

    expect(response?.status()).toBe(404);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      viewerCopy.public_links_viewer_missing_title,
    );
    await expect(page.getByText(viewerCopy.public_links_viewer_missing_hint)).toBeVisible();

    const themeColors = await page
      .locator('meta[name="theme-color"]')
      .evaluateAll((tags) => tags.map((tag) => tag.getAttribute("content")));

    expect(themeColors).toEqual([THEME_COLOR]);
  });

  test("records an open once the page is up", async ({ page }) => {
    const beacon = await interceptOpenBeacon(page, PUBLIC_POST_LINK.token);

    await page.goto(publicLinkPath(PUBLIC_POST_LINK));

    await beacon.sent;
  });

  test("starts sign-up through the link's start endpoint", async ({ page }) => {
    await page.goto(publicLinkPath(PUBLIC_POST_LINK));

    await expect(page.getByRole("link", { name: connectCopy.connect_viewer_cta })).toHaveAttribute(
      "href",
      new RegExp(`/public-links/${PUBLIC_POST_LINK.token}/start$`, "u"),
    );
  });

  test("shows the quoted reply behind a decision's citation", async ({ page }) => {
    const beacon = await interceptOpenBeacon(page, PUBLIC_DECISION_LINK.token);

    await page.goto(publicLinkPath(PUBLIC_DECISION_LINK));
    await beacon.sent;
    await page.getByRole("button", { name: CITED_TEXT }).click();

    await expect(page.locator(OPEN_POPOVER)).toContainText(CITED_REPLY.text);
  });

  test("shows the chat's prompt, the answer's heading and its collapsed steps", async ({
    page,
  }) => {
    await page.goto(publicLinkPath(PUBLIC_CHAT_LINK));

    await expect(page.locator("[data-chat-prompt]")).toContainText(PUBLIC_CHAT_PROMPT);
    await expect(page.getByRole("heading", { level: 2, name: PUBLIC_CHAT_HEADING })).toBeVisible();
    await expect(page.getByText(`${PUBLIC_CHAT_STEP_TOTAL} steps`, { exact: true })).toBeVisible();
  });
});
