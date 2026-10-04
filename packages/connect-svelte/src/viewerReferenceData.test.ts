import type { ViewResources } from "./types";
import { externalRefOfTarget } from "@reintersect/effect/schema/connectorReferences";
import { referenceDetailsOfRecord } from "@reintersect/effect/schema/connectorResourceProjection";
import { connectViewReferenceKey } from "@reintersect/effect/schema/connectView";
import { parseWebReferenceUrl } from "@reintersect/effect/schema/externalReferences";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  CRAWLED_LINK,
  CRAWLED_PREVIEW,
  PREVIEW_RESOURCES,
  SCREEN_STUDIO_SHARE_ID,
} from "./viewerContentFixtures";
import { linkImageUrl, screenStudioUrl, webPageOf, webPageRow } from "./viewerReferenceData";

const BACKEND_URL = "https://api.test";

const UNCRAWLED_URL = "https://www.example.com/blog/why-sync-engines-stall";

const webLookup = (url: string) => {
  const target = parseWebReferenceUrl(url);
  if (target === undefined) throw new Error(`not a web link: ${url}`);

  return { provider: "Web" as const, externalRef: externalRefOfTarget(target), url };
};

const KEYED_SCREEN_STUDIO = {
  ...PREVIEW_RESOURCES,
  screenStudio: {
    [SCREEN_STUDIO_SHARE_ID]: {
      videoUrl: "/connect/screen-studio/conn/key/reply/ZwyKdN4t/video",
      posterUrl: "/connect/screen-studio/conn/key/reply/ZwyKdN4t/poster",
    },
  },
} satisfies ViewResources;

describe("webPageOf", () => {
  it("finds a crawled page under the externalRef a reference node looks up", () => {
    const lookup = webLookup(CRAWLED_LINK.url);

    expect(lookup.externalRef).toBe(connectViewReferenceKey(CRAWLED_LINK));
    expect(webPageOf(PREVIEW_RESOURCES, lookup)).toMatchObject({
      externalRef: lookup.externalRef,
      identifier: CRAWLED_LINK.identifier,
      host: "example.com",
      preview: CRAWLED_PREVIEW,
    });
  });

  it("settles nothing for an uncrawled link, another provider or no lookup", () => {
    expect(webPageOf(PREVIEW_RESOURCES, webLookup(UNCRAWLED_URL))).toBeUndefined();
    expect(
      webPageOf(PREVIEW_RESOURCES, { ...webLookup(CRAWLED_LINK.url), provider: "Github" }),
    ).toBeUndefined();
    expect(webPageOf(PREVIEW_RESOURCES, undefined)).toBeUndefined();
  });
});

describe("webPageRow", () => {
  it("reads back as a ready web page with the crawled title, site and keyed image", () => {
    const page = webPageOf(PREVIEW_RESOURCES, webLookup(CRAWLED_LINK.url));
    if (page === undefined) throw new Error("no crawled page");

    const row = webPageRow(page);
    const details = referenceDetailsOfRecord({
      ...row,
      externalCreatedAt: null,
      externalUpdatedAt: null,
      syncedAt: new Date(row.syncedAt),
    });

    expect(row).toMatchObject({ provider: "Web", externalRef: page.externalRef, goneAt: null });
    expect(Option.getOrUndefined(details)).toMatchObject({
      provider: "web",
      crawlStatus: "ready",
      title: CRAWLED_PREVIEW.title,
      description: CRAWLED_PREVIEW.description,
      siteName: CRAWLED_PREVIEW.siteName,
      host: "example.com",
      webPageId: CRAWLED_PREVIEW.webPageId,
      image: { key: CRAWLED_PREVIEW.image.url, width: 1200, height: 630 },
      favicon: null,
    });
  });
});

describe("linkImageUrl", () => {
  it("asks the keyed image route for one rung on the backend the browser calls", () => {
    expect(
      linkImageUrl({
        backendUrl: BACKEND_URL,
        imageKey: "/connect/link-image/conn/key/reply/web_page",
        width: 480,
        format: "avif",
      }),
    ).toBe(`${BACKEND_URL}/connect/link-image/conn/key/reply/web_page?w=480&f=avif`);
  });
});

describe("screenStudioUrl", () => {
  it("resolves the share's keyed video and poster against the backend", () => {
    const options = { resources: KEYED_SCREEN_STUDIO, backendUrl: BACKEND_URL };

    expect(screenStudioUrl({ ...options, id: SCREEN_STUDIO_SHARE_ID, media: "video" })).toBe(
      `${BACKEND_URL}/connect/screen-studio/conn/key/reply/ZwyKdN4t/video`,
    );
    expect(screenStudioUrl({ ...options, id: SCREEN_STUDIO_SHARE_ID, media: "poster" })).toBe(
      `${BACKEND_URL}/connect/screen-studio/conn/key/reply/ZwyKdN4t/poster`,
    );
  });

  it("has no URL for a share the page does not carry", () => {
    expect(
      screenStudioUrl({
        resources: KEYED_SCREEN_STUDIO,
        backendUrl: BACKEND_URL,
        id: "Unknown1",
        media: "video",
      }),
    ).toBeUndefined();
  });
});
