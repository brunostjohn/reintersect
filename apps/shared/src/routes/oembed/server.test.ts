import type { RequestHandler } from "./$types";
import { m } from "@reintersect/copy/messages";
import { getPublicLinkEmbedHtml } from "@reintersect/effect/schema/permalinkUrls";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PUBLIC_LINK_STORY_FIXTURES } from "$lib/publicLinks/publicLinkStoryFixture";
import { fakeBackendFetch, PUBLIC_LINK_FIXTURE_TOKENS } from "$lib/server/publicLinkWireFixture";
import { FIXTURE_SHARED_ORIGIN } from "$lib/server/recapWireFixture";
import { config, GET } from "./+server";

vi.mock("$env/static/private", () => ({
  APP_DEPLOYMENT_ENV: "",
  CI: "",
  VERCEL: "",
  SHARED_ISR_BYPASS_TOKEN: "",
}));

vi.mock("$env/dynamic/private", () => ({ env: { APP_DEPLOYMENT_ENV: "dev" } }));

type RequestEvent = Parameters<RequestHandler>[0];

const pageUrl = (segment: string, token: string) => `${FIXTURE_SHARED_ORIGIN}/${segment}/${token}`;

const requestOembed = (query: Record<string, string>) =>
  GET({
    url: new URL(`${FIXTURE_SHARED_ORIGIN}/oembed?${new URLSearchParams(query)}`),
  } as unknown as RequestEvent);

const expectEmpty = async (response: Response, status: number) => {
  expect(response.status).toBe(status);
  expect(await response.text()).toBe("");
};

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(fakeBackendFetch));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("oEmbed route", () => {
  it("never joins the ISR cache", () => {
    expect(config).toEqual({ isr: false });
  });

  it.each([
    ["post", "post", PUBLIC_LINK_FIXTURE_TOKENS.post, PUBLIC_LINK_STORY_FIXTURES.post],
    [
      "decision",
      "decision",
      PUBLIC_LINK_FIXTURE_TOKENS.decision,
      PUBLIC_LINK_STORY_FIXTURES.decision,
    ],
    ["chat", "agentChat", PUBLIC_LINK_FIXTURE_TOKENS.chat, PUBLIC_LINK_STORY_FIXTURES.chat],
  ] as const)(
    "describes a /%s link as the compact card iframe",
    async (segment, kind, token, link) => {
      const response = await requestOembed({ url: pageUrl(segment, token), format: "json" });
      const { title } = link.link;

      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toBe("application/json");
      expect(response.headers.get("cache-control")).toBe("public, max-age=300");
      expect(await response.json()).toEqual({
        type: "rich",
        version: "1.0",
        title,
        provider_name: "Reintersect",
        provider_url: "https://reintersect.com",
        html: getPublicLinkEmbedHtml({
          origin: FIXTURE_SHARED_ORIGIN,
          kind,
          token,
          frameTitle: m.public_links_embed_frame_title({ title }),
        }),
        width: 560,
        height: 188,
        thumbnail_url: `${pageUrl(segment, token)}/og.png`,
        thumbnail_width: 1200,
        thumbnail_height: 630,
        cache_age: 3600,
      });
    },
  );

  it("fits the iframe inside the consumer's maxwidth", async () => {
    const url = pageUrl("post", PUBLIC_LINK_FIXTURE_TOKENS.post);
    const narrow = await (await requestOembed({ url, maxwidth: "400", maxheight: "300" })).json();
    const tiny = await (await requestOembed({ url, maxwidth: "120" })).json();

    expect([narrow.width, narrow.height]).toEqual([400, 188]);
    expect(narrow.html).toBe(
      getPublicLinkEmbedHtml({
        origin: FIXTURE_SHARED_ORIGIN,
        kind: "post",
        token: PUBLIC_LINK_FIXTURE_TOKENS.post,
        frameTitle: m.public_links_embed_frame_title({
          title: PUBLIC_LINK_STORY_FIXTURES.post.link.title,
        }),
        width: 400,
      }),
    );
    expect(tiny.width).toBe(120);
    expect(tiny.html).toContain('width="120" height="188"');
  });

  it("accepts the page URL with a trailing slash", async () => {
    const response = await requestOembed({
      url: `${pageUrl("decision", PUBLIC_LINK_FIXTURE_TOKENS.decision)}/`,
    });

    expect(response.status).toBe(200);
  });

  it.each([
    ["no url", {}],
    ["another site", { url: `https://example.com/post/${PUBLIC_LINK_FIXTURE_TOKENS.post}` }],
    ["the embed path", { url: pageUrl("embed/post", PUBLIC_LINK_FIXTURE_TOKENS.post) }],
    ["a malformed token", { url: pageUrl("post", "short") }],
  ])("answers 400 for %s", async (_case, query) => {
    await expectEmpty(await requestOembed(query), 400);
  });

  it("answers 501 for any format but json", async () => {
    await expectEmpty(
      await requestOembed({
        url: pageUrl("post", PUBLIC_LINK_FIXTURE_TOKENS.post),
        format: "xml",
      }),
      501,
    );
  });

  it("answers 404 for a stopped link and for a chat token under another kind", async () => {
    await expectEmpty(
      await requestOembed({ url: pageUrl("post", PUBLIC_LINK_FIXTURE_TOKENS.missing) }),
      404,
    );
    await expectEmpty(
      await requestOembed({ url: pageUrl("post", PUBLIC_LINK_FIXTURE_TOKENS.chat) }),
      404,
    );
  });

  it.each([
    PUBLIC_LINK_FIXTURE_TOKENS.unavailable,
    PUBLIC_LINK_FIXTURE_TOKENS.rateLimited,
    PUBLIC_LINK_FIXTURE_TOKENS.unreachable,
  ])("answers 503 when the backend can't answer for %s", async (token) => {
    await expectEmpty(await requestOembed({ url: pageUrl("chat", token) }), 503);
  });
});
