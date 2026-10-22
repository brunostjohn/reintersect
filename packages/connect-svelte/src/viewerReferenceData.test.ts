import type { ViewResources } from "./types";
import { externalRefOfTarget } from "@reintersect/effect/schema/connectorReferences";
import { referenceDetailsOfRecord } from "@reintersect/effect/schema/connectorResourceProjection";
import { connectViewReferenceKey } from "@reintersect/effect/schema/connectView";
import {
  parseExternalReferenceUrl,
  parseWebReferenceUrl,
} from "@reintersect/effect/schema/externalReferences";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  CRAWLED_LINK,
  CRAWLED_PREVIEW,
  PREVIEW_RESOURCES,
  SCREEN_STUDIO_SHARE_ID,
} from "./viewerContentFixtures";
import {
  connectorRecordRow,
  linkImageUrl,
  screenStudioUrl,
  webPageOf,
  webPageRow,
} from "./viewerReferenceData";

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

const PULL_REQUEST = {
  provider: "github",
  kind: "pull_request",
  owner: "acme",
  repo: "repo",
  identifier: "acme/repo#12",
  url: "https://github.com/acme/repo/pull/12",
  title: "Cap the memory window",
  description: "The extraction window now stops at 60000 characters.",
  number: 12,
  state: "merged",
  draft: false,
  author: "brunostjohn",
  baseBranch: "dev",
  headBranch: "memory-window",
  additions: 30,
  deletions: 2,
  changedFiles: 3,
  checks: null,
  updatedAt: "2026-09-21T00:00:00Z",
  createdAt: "2026-09-20T00:00:00Z",
  mergedAt: "2026-09-21T00:00:00Z",
  closedAt: "2026-09-21T00:00:00Z",
  labels: [],
  requestedReviewers: [],
  reviewDecision: null,
  reviewers: [],
  mergeableState: null,
  milestone: null,
  headSha: null,
  commentCount: 0,
  authorAvatarUrl: null,
} as const;

const githubLookup = () => {
  const target = parseExternalReferenceUrl(PULL_REQUEST.url);
  if (target === undefined) throw new Error("not a GitHub link");

  return { provider: "Github" as const, externalRef: externalRefOfTarget(target), url: "" };
};

const recordResources = (lookup: ReturnType<typeof githubLookup>) =>
  ({
    ...PREVIEW_RESOURCES,
    references: {
      [connectViewReferenceKey(PULL_REQUEST)]: {
        provider: "github",
        kind: "pull_request",
        title: PULL_REQUEST.title,
        url: PULL_REQUEST.url,
        identifier: PULL_REQUEST.identifier,
        record: { externalRef: lookup.externalRef, details: PULL_REQUEST },
      },
    },
  }) satisfies ViewResources;

describe("connectorRecordRow", () => {
  it("reads a snapshotted GitHub record back as the pull request the block draws", () => {
    const lookup = githubLookup();
    const row = connectorRecordRow(recordResources(lookup), lookup);
    if (row === undefined) throw new Error("no record row");

    const details = referenceDetailsOfRecord({
      ...row,
      externalCreatedAt: null,
      externalUpdatedAt: null,
      syncedAt: new Date(row.syncedAt),
    });

    expect(row).toMatchObject({
      provider: "Github",
      externalRef: lookup.externalRef,
      goneAt: null,
    });
    expect(Option.getOrUndefined(details)).toMatchObject({
      provider: "github",
      kind: "pull_request",
      number: 12,
      state: "merged",
      title: PULL_REQUEST.title,
    });
  });

  it("settles nothing for a reference the page carries no record for", () => {
    const lookup = githubLookup();

    expect(connectorRecordRow(PREVIEW_RESOURCES, lookup)).toBeUndefined();
    expect(
      connectorRecordRow(recordResources(lookup), {
        ...lookup,
        externalRef: "github:pr:acme/repo#13",
      }),
    ).toBeUndefined();
    expect(connectorRecordRow(recordResources(lookup), undefined)).toBeUndefined();
  });

  it("drops a stored record whose details no longer decode instead of failing the page", () => {
    const lookup = githubLookup();
    const resources = recordResources(lookup);
    const reference = resources.references[connectViewReferenceKey(PULL_REQUEST)];
    if (reference === undefined) throw new Error("no reference");

    const stale = {
      ...resources,
      references: {
        [connectViewReferenceKey(PULL_REQUEST)]: {
          ...reference,
          record: { externalRef: lookup.externalRef, details: { provider: "github" } },
        },
      },
    } satisfies ViewResources;

    expect(connectorRecordRow(stale, lookup)).toBeUndefined();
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
