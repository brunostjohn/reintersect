import { expect, test } from "@playwright/test";
import viewerCopy from "@reintersect/copy/messages/en/public-links-viewer.json" with {
  type: "json",
};
import {
  getPublicLinkEmbedUrl,
  PUBLIC_LINK_EMBED_HEIGHT,
  PUBLIC_LINK_EMBED_WIDTH,
  publicLinkPath,
} from "@reintersect/effect/schema/permalinkUrls";
import {
  PUBLIC_LINKS,
  PUBLIC_POST_LINK,
  type SeededPublicLink,
} from "$e2e/fixtures/publicLinkData";

const IFRAME_SRC = /<iframe src="([^"]+)"/u;

const embedPath = (link: SeededPublicLink) => `/embed${publicLinkPath(link)}`;

test.describe("public link embeds", () => {
  for (const link of PUBLIC_LINKS) {
    test(`lets any site frame the ${link.kind} card`, async ({ request }) => {
      const response = await request.get(embedPath(link));
      const headers = response.headers();

      expect(response.status()).toBe(200);
      expect(headers["x-frame-options"]).toBeUndefined();
      expect(headers["content-security-policy"]).toContain("frame-ancestors *");
    });

    test(`opens the ${link.kind} page in a new tab from the card`, async ({ page }) => {
      await page.goto(embedPath(link));

      const card = page.getByRole("link", {
        name: viewerCopy.public_links_viewer_embed_open_label.replace("{title}", link.heading),
      });

      await expect(card).toHaveAttribute("target", "_blank");
      await expect(card).toHaveAttribute("href", publicLinkPath(link));
    });

    test(`renders the ${link.kind} preview image`, async ({ request }) => {
      const response = await request.get(`${publicLinkPath(link)}/og.png`);

      expect(response.status()).toBe(200);
      expect(response.headers()["content-type"]).toBe("image/png");
    });
  }

  test("answers a malformed embed link with the card's missing state", async ({ page }) => {
    const response = await page.goto("/embed/post/short");

    expect(response?.status()).toBe(404);
    expect(response?.headers()["x-frame-options"]).toBeUndefined();
    await expect(page.locator("[data-embed-card]")).toContainText(
      viewerCopy.public_links_viewer_missing_title,
    );
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(0);
  });

  test("describes a page as a rich oEmbed that frames its card", async ({ request, baseURL }) => {
    const pageUrl = new URL(publicLinkPath(PUBLIC_POST_LINK), baseURL);
    const response = await request.get("/oembed", { params: { url: pageUrl.toString() } });

    expect(response.status()).toBe(200);

    const oembed = await response.json();
    const [, iframeSrc] = IFRAME_SRC.exec(oembed.html) ?? [];

    expect(oembed).toMatchObject({
      type: "rich",
      title: PUBLIC_POST_LINK.heading,
      width: PUBLIC_LINK_EMBED_WIDTH,
      height: PUBLIC_LINK_EMBED_HEIGHT,
    });
    expect(iframeSrc).toBe(getPublicLinkEmbedUrl({ origin: pageUrl.origin, ...PUBLIC_POST_LINK }));
  });
});
