import { m } from "@reintersect/copy/messages";
import { getPublicLinkEmbedHtml } from "@reintersect/effect/schema/permalinkUrls";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { oembedWidth, parseOembedPageUrl, publicLinkOembed } from "./oembed";

const SHARE_ORIGIN = "https://dev.shared-internal.corp.reintersect.com";

const TOKEN = "q3Vb8Zp1-xY_4mT0wLr9sKc2dNe7hJa5uGf6iOo8PzE";

const parse = (url: string | null, shareOrigin = SHARE_ORIGIN) =>
  parseOembedPageUrl({ url, shareOrigin });

describe("oEmbed page URL", () => {
  it.each([
    ["post", "post"],
    ["decision", "decision"],
    ["chat", "agentChat"],
    ["message", "chatMessage"],
    ["conversation", "chatConversation"],
  ] as const)("accepts a /%s page on the share origin", (segment, kind) => {
    expect(parse(`${SHARE_ORIGIN}/${segment}/${TOKEN}`)).toEqual(
      Option.some({ kind, token: TOKEN }),
    );
  });

  it("tolerates a trailing slash on the page path and on the share origin", () => {
    const expected = Option.some({ kind: "post", token: TOKEN });

    expect(parse(`${SHARE_ORIGIN}/post/${TOKEN}/`)).toEqual(expected);
    expect(parse(`${SHARE_ORIGIN}/post/${TOKEN}`, `${SHARE_ORIGIN}/`)).toEqual(expected);
  });

  it.each([
    ["no url", null],
    ["not a URL", "post/abc"],
    ["another site", `https://example.com/post/${TOKEN}`],
    ["another share deployment", `https://shared.reintersect.com/post/${TOKEN}`],
    ["the embed path", `${SHARE_ORIGIN}/embed/post/${TOKEN}`],
    ["a call recap", `${SHARE_ORIGIN}/call/${TOKEN}`],
    ["a malformed token", `${SHARE_ORIGIN}/post/${TOKEN.slice(1)}`],
  ])("rejects %s", (_case, url) => {
    expect(parse(url)).toEqual(Option.none());
  });
});

describe("oEmbed width", () => {
  it.each(["1", "120", "300", "559", "560", "561", "4000"])(
    "never answers wider than maxwidth %s",
    (maxwidth) => {
      expect(oembedWidth(maxwidth)).toBeLessThanOrEqual(Number(maxwidth));
    },
  );

  it.each([
    [null, 560],
    ["400", 400],
    ["400.7", 400],
    ["300", 300],
    ["120", 120],
    ["1200", 560],
    ["0", 560],
    ["-40", 560],
    ["wide", 560],
  ])("answers maxwidth %s with %i", (maxwidth, width) => {
    expect(oembedWidth(maxwidth)).toBe(width);
  });
});

describe("public link oEmbed body", () => {
  it("describes the compact card with the exact iframe the dashboard copies", () => {
    const title = `Ship "v2" <now>`;

    expect(
      publicLinkOembed({ origin: SHARE_ORIGIN, kind: "decision", token: TOKEN, title, width: 560 }),
    ).toEqual({
      type: "rich",
      version: "1.0",
      title,
      provider_name: "Reintersect",
      provider_url: "https://reintersect.com",
      html: getPublicLinkEmbedHtml({
        origin: SHARE_ORIGIN,
        kind: "decision",
        token: TOKEN,
        frameTitle: m.public_links_embed_frame_title({ title }),
      }),
      width: 560,
      height: 188,
      thumbnail_url: `${SHARE_ORIGIN}/decision/${TOKEN}/og.png`,
      thumbnail_width: 1200,
      thumbnail_height: 630,
      cache_age: 3600,
    });
  });

  it("narrows the iframe and the reported width together", () => {
    const body = publicLinkOembed({
      origin: SHARE_ORIGIN,
      kind: "agentChat",
      token: TOKEN,
      title: "Pricing page rewrite",
      width: 400,
    });

    expect(body.width).toBe(400);
    expect(body.html).toBe(
      getPublicLinkEmbedHtml({
        origin: SHARE_ORIGIN,
        kind: "agentChat",
        token: TOKEN,
        frameTitle: m.public_links_embed_frame_title({ title: "Pricing page rewrite" }),
        width: 400,
      }),
    );
    expect(body.html).toContain('width="400" height="188"');
  });
});
