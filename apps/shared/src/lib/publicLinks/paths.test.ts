import { describe, expect, it } from "vitest";
import { isPublicLinkEmbedPath, isPublicLinkPath, publicLinkOembedUrl } from "./paths";

const ORIGIN = "https://shared.reintersect.com";

const TOKEN = "q3Vb8Zp1-xY_4mT0wLr9sKc2dNe7hJa5uGf6iOo8PzE";

describe("public link paths", () => {
  it("points oEmbed consumers at the page URL as JSON", () => {
    const oembed = new URL(
      publicLinkOembedUrl({ origin: ORIGIN, kind: "agentChat", token: TOKEN }),
    );

    expect(oembed.origin + oembed.pathname).toBe(`${ORIGIN}/oembed`);
    expect(Object.fromEntries(oembed.searchParams)).toEqual({
      url: `${ORIGIN}/chat/${TOKEN}`,
      format: "json",
    });
  });

  it.each([
    [`/post/${TOKEN}`, true, false],
    [`/decision/${TOKEN}`, true, false],
    ["/chat/not-a-token", true, false],
    [`/message/${TOKEN}`, true, false],
    [`/conversation/${TOKEN}`, true, false],
    [`/embed/chat/${TOKEN}`, false, true],
    [`/embed/message/${TOKEN}`, false, true],
    [`/embed/conversation/${TOKEN}`, false, true],
    ["/embed/decision/short", false, true],
    [`/post/${TOKEN}/og.png`, false, false],
    [`/conversation/${TOKEN}/og.png`, false, false],
    [`/embed/post/${TOKEN}/og.png`, false, false],
    [`/call/${TOKEN}`, false, false],
    [`/embed/call/${TOKEN}`, false, false],
    ["/post/", false, false],
    ["/oembed", false, false],
  ])("tells %s apart: page %s, embed %s", (pathname, page, embed) => {
    expect(isPublicLinkPath(pathname)).toBe(page);
    expect(isPublicLinkEmbedPath(pathname)).toBe(embed);
  });
});
