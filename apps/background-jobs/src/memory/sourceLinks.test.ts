import type { JSONContent } from "@tiptap/core";
import type { MemoryLinkedRecord } from "#memory/sourceLinks";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { normalizeLinkUrl } from "@reintersect/effect/links";
import { parseConnectorResourceUrl, webRef } from "@reintersect/effect/schema";
import { WebPages } from "@reintersect/effect/services";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  createAllDbsLayer,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Array, Effect, Layer, Option } from "effect";
import {
  linksFor,
  loadPostLinks,
  MEMORY_LINK_BLOCK_HEADER,
  MEMORY_LINK_EXCERPT_MAX_CHARS,
  MEMORY_MESSAGE_LINKS_MAX,
  MEMORY_MESSAGE_LINKS_MAX_CHARS,
  renderLinkBlock,
  sharedLinkedRecord,
  withLinkBlock,
} from "#memory/sourceLinks";

const TRUNCATED = " [truncated]";
const PRICING_URL = "https://acme.test/pricing";
const ISSUE_URL = "https://linear.app/reintersect/issue/REI-123";
const POST_ID = "memory-source-links-post";
const WEB_PAGE_ID = "memory-source-links-page";

const record = (overrides: Partial<MemoryLinkedRecord> = {}): MemoryLinkedRecord => ({
  about: "Plans and prices for Acme Cloud.",
  connectorResourceId: "resource-1",
  excerpt: "The Team plan costs $96 per seat per year.",
  externalRef: webRef(PRICING_URL),
  heading: `Acme pricing (${PRICING_URL})`,
  kind: "page",
  publicContent: true,
  publicHeading: `Acme pricing (${PRICING_URL})`,
  site: "Acme",
  source: null,
  url: PRICING_URL,
  ...overrides,
});

describe("sharedLinkedRecord", () => {
  it("keeps a public web page as it is", () => {
    expect(sharedLinkedRecord(record())).toStrictEqual(record());
  });

  it("drops what a connector read and keeps only the link for everything else", () => {
    const issue = record({
      about: "The digest window moves to Friday.",
      excerpt: "Comment: we agreed Friday with finance.",
      externalRef: "linear:issue:REI-123",
      heading: `REI-123 · Move the digest window to Friday (${ISSUE_URL})`,
      kind: "issue",
      publicContent: false,
      publicHeading: `REI-123 (${ISSUE_URL})`,
      site: null,
      source: "Linear",
      url: ISSUE_URL,
    });

    expect(sharedLinkedRecord(issue)).toStrictEqual({
      ...issue,
      about: null,
      excerpt: null,
      heading: `REI-123 (${ISSUE_URL})`,
    });
  });
});

describe("renderLinkBlock", () => {
  it("renders one group per record under the header", () => {
    const rendered = renderLinkBlock([record()]);

    expect(rendered.block).toBe(
      [
        MEMORY_LINK_BLOCK_HEADER,
        `Acme pricing (${PRICING_URL})`,
        "kind: page",
        "site: Acme",
        "about: Plans and prices for Acme Cloud.",
        "excerpt: The Team plan costs $96 per seat per year.",
      ].join("\n"),
    );
    expect(rendered.linked).toStrictEqual([
      {
        connectorResourceId: "resource-1",
        externalRef: webRef(PRICING_URL),
        externalUrl: PRICING_URL,
        text: rendered.block.slice(MEMORY_LINK_BLOCK_HEADER.length + 1),
      },
    ]);
  });

  it("names the source for a provider record and skips empty lines", () => {
    const rendered = renderLinkBlock([
      record({ about: "", excerpt: null, kind: "issue", site: null, source: "Linear" }),
    ]);

    expect(rendered.block).toBe(
      [
        MEMORY_LINK_BLOCK_HEADER,
        `Acme pricing (${PRICING_URL})`,
        "kind: issue",
        "source: Linear",
      ].join("\n"),
    );
  });

  it("clips a long excerpt", () => {
    const rendered = renderLinkBlock([
      record({ excerpt: "x".repeat(MEMORY_LINK_EXCERPT_MAX_CHARS + 50) }),
    ]);

    expect(rendered.block).toContain(
      `excerpt: ${"x".repeat(MEMORY_LINK_EXCERPT_MAX_CHARS)}${TRUNCATED}`,
    );
  });

  it("keeps at most four records and the block within its budget", () => {
    const many = Array.makeBy(MEMORY_MESSAGE_LINKS_MAX + 2, (index) =>
      record({
        connectorResourceId: `resource-${index}`,
        excerpt: "y".repeat(MEMORY_LINK_EXCERPT_MAX_CHARS),
        externalRef: `web:https://acme.test/${index}`,
      }),
    );
    const rendered = renderLinkBlock(many);

    expect(rendered.linked.length).toBeLessThanOrEqual(MEMORY_MESSAGE_LINKS_MAX);
    expect(rendered.linked.length).toBeGreaterThan(0);
    expect(rendered.block.length).toBeLessThanOrEqual(MEMORY_MESSAGE_LINKS_MAX_CHARS);
    for (const linked of rendered.linked) {
      expect(rendered.block).toContain(linked.text);
    }
  });

  it("renders nothing without records", () => {
    expect(renderLinkBlock([])).toStrictEqual({ block: "", linked: [] });
  });
});

describe("withLinkBlock", () => {
  it("appends the block after the body", () => {
    const rendered = renderLinkBlock([record()]);

    expect(withLinkBlock("Moving to the Team plan.", rendered)).toBe(
      `Moving to the Team plan.\n\n${rendered.block}`,
    );
  });

  it("leaves the body alone without links", () => {
    expect(withLinkBlock("Moving to the Team plan.", renderLinkBlock([]))).toBe(
      "Moving to the Team plan.",
    );
  });
});

const testLayer = WebPages.Default.pipe(Layer.provideMerge(createAllDbsLayer({ seed: true })));

const referenceNode = (): JSONContent => ({
  type: "externalReference",
  attrs: {
    provider: "web",
    identifier: normalizeLinkUrl(PRICING_URL),
    url: PRICING_URL,
    title: "Acme pricing",
  },
});

const postContent: JSONContent = {
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        { type: "text", text: "We move to the Team plan, see " },
        referenceNode(),
        { type: "text", text: " and " },
        { type: "text", text: "the issue", marks: [{ type: "link", attrs: { href: ISSUE_URL } }] },
        { type: "text", text: " and " },
        {
          type: "text",
          text: "a blog",
          marks: [{ type: "link", attrs: { href: "https://blog.test/post" } }],
        },
      ],
    },
  ],
};

const issueRef = Option.getOrThrow(parseConnectorResourceUrl(ISSUE_URL)).externalRef;
const pricingRef = webRef(normalizeLinkUrl(PRICING_URL));

const seedBoundRecords = Effect.fn("test.seedBoundRecords")(function* (dismissIssue: boolean) {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPost.create({
    data: {
      id: POST_ID,
      authorId: BRUNO_MEMBER_ID,
      content: postContent,
      teamId: ALL_HANDS_TEAM_ID,
      title: { type: "doc", content: [] },
    },
  });
  yield* db.webPage.create({
    data: {
      id: WEB_PAGE_ID,
      normalizedUrl: normalizeLinkUrl(PRICING_URL),
      url: PRICING_URL,
      status: "Ready",
      content: {
        create: {
          version: 1,
          text: "The Team plan costs $96 per seat per year.",
          source: "readability",
          truncated: false,
          fetchedAt: new Date(),
        },
      },
    },
  });
  yield* db.connectorResource.create({
    data: {
      id: "memory-source-links-web",
      organizationId: REINTERSECT_ORG_ID,
      provider: "Web",
      externalRef: pricingRef,
      url: PRICING_URL,
      title: "Acme pricing",
      description: "Plans and prices for Acme Cloud.",
      details: {
        _tag: "web",
        version: 3,
        webPageId: WEB_PAGE_ID,
        host: "acme.test",
        crawlStatus: "ready",
        siteName: "Acme",
      },
      syncedAt: new Date(),
      webPageId: WEB_PAGE_ID,
    },
  });
  yield* db.connectorResource.create({
    data: {
      id: "memory-source-links-issue",
      organizationId: REINTERSECT_ORG_ID,
      provider: "Linear",
      externalRef: issueRef,
      url: ISSUE_URL,
      title: "Move the digest window to Friday",
      description: "The digest window moves to Friday.",
      details: { _tag: "linear", identifier: "REI-123" },
      syncedAt: null,
    },
  });
  yield* db.postResource.createMany({
    data: [
      {
        organizationId: REINTERSECT_ORG_ID,
        postId: POST_ID,
        provider: "Web",
        externalRef: pricingRef,
        boundBy: "post",
      },
      {
        organizationId: REINTERSECT_ORG_ID,
        postId: POST_ID,
        provider: "Linear",
        externalRef: issueRef,
        boundBy: "post",
        dismissedAt: dismissIssue ? new Date() : null,
      },
    ],
  });
});

describe("loadPostLinks", () => {
  it.effect(
    "matches bound records to the message and reads the page body",
    () =>
      Effect.gen(function* () {
        yield* seedBoundRecords(false);

        const loaded = yield* loadPostLinks({
          contents: [{ content: postContent, key: POST_ID }],
          organizationId: REINTERSECT_ORG_ID,
          postId: POST_ID,
        });
        const links = linksFor(loaded, POST_ID);

        expect(Array.map(links, ({ externalRef }) => externalRef)).toStrictEqual([
          pricingRef,
          issueRef,
        ]);
        expect(links[0]).toMatchObject({
          about: "Plans and prices for Acme Cloud.",
          connectorResourceId: "memory-source-links-web",
          excerpt: "The Team plan costs $96 per seat per year.",
          heading: `Acme pricing (${PRICING_URL})`,
          kind: "page",
          site: "Acme",
          source: null,
        });
        expect(links[1]).toMatchObject({
          about: "The digest window moves to Friday.",
          excerpt: null,
          publicContent: false,
          source: "Linear",
        });
        expect(links[1]?.heading).toContain(`(${ISSUE_URL})`);
        expect(links[1]?.publicHeading).toContain(`(${ISSUE_URL})`);
        expect(links[1]?.publicHeading).not.toContain("Move the digest window to Friday");
        expect(links[0]).toMatchObject({
          publicContent: true,
          publicHeading: `Acme pricing (${PRICING_URL})`,
        });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves out a restricted record so its text never reaches shared memory",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedBoundRecords(false);
        yield* db.connectorResource.update({
          where: { id: "memory-source-links-issue" },
          data: { restricted: true },
        });

        const loaded = yield* loadPostLinks({
          contents: [{ content: postContent, key: POST_ID }],
          organizationId: REINTERSECT_ORG_ID,
          postId: POST_ID,
        });

        expect(
          Array.map(linksFor(loaded, POST_ID), ({ externalRef }) => externalRef),
        ).toStrictEqual([pricingRef]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "uses the page summary in place of the raw excerpt once it exists",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedBoundRecords(false);
        yield* db.webPageContent.update({
          where: { webPageId: WEB_PAGE_ID },
          data: {
            summaryShort: "Acme pricing page.",
            summaryText: "The Team plan costs $96 per seat per year, billed yearly.",
            summarizedVersion: 1,
          },
        });

        const loaded = yield* loadPostLinks({
          contents: [{ content: postContent, key: POST_ID }],
          organizationId: REINTERSECT_ORG_ID,
          postId: POST_ID,
        });

        expect(linksFor(loaded, POST_ID)[0]?.excerpt).toBe(
          "Acme pricing page. The Team plan costs $96 per seat per year, billed yearly.",
        );
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "names a story reference by its kind and never by its title",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const storyUrl = "https://app.reintersect.com/stories/memory-source-links-story";
        const storyRef = "reintersect:story:memory-source-links-story";
        const storyContent: JSONContent = {
          type: "doc",
          content: [
            {
              type: "paragraph",
              content: [
                {
                  type: "externalReference",
                  attrs: {
                    provider: "reintersect",
                    identifier: "story:memory-source-links-story",
                    url: storyUrl,
                    title: null,
                  },
                },
              ],
            },
          ],
        };

        yield* db.teamMessageBoardPost.create({
          data: {
            id: POST_ID,
            authorId: BRUNO_MEMBER_ID,
            content: storyContent,
            teamId: ALL_HANDS_TEAM_ID,
            title: { type: "doc", content: [] },
          },
        });
        yield* db.connectorResource.create({
          data: {
            id: "memory-source-links-story",
            organizationId: REINTERSECT_ORG_ID,
            provider: "Reintersect",
            externalRef: storyRef,
            url: storyUrl,
            title: "Story",
            description: "",
            details: {
              _tag: "reintersect",
              version: 3,
              kind: "story",
              storyId: "memory-source-links-story",
            },
            syncedAt: new Date(),
          },
        });
        yield* db.postResource.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            postId: POST_ID,
            provider: "Reintersect",
            externalRef: storyRef,
            boundBy: "post",
          },
        });

        const loaded = yield* loadPostLinks({
          contents: [{ content: storyContent, key: POST_ID }],
          organizationId: REINTERSECT_ORG_ID,
          postId: POST_ID,
        });

        expect(linksFor(loaded, POST_ID)).toMatchObject([
          {
            externalRef: storyRef,
            heading: `Story (${storyUrl})`,
            kind: "story",
            publicHeading: `Story (${storyUrl})`,
            source: "Reintersect",
          },
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves out a dismissed binding and a plain web link",
    () =>
      Effect.gen(function* () {
        yield* seedBoundRecords(true);

        const loaded = yield* loadPostLinks({
          contents: [{ content: postContent, key: POST_ID }],
          organizationId: REINTERSECT_ORG_ID,
          postId: POST_ID,
        });

        expect(
          Array.map(linksFor(loaded, POST_ID), ({ externalRef }) => externalRef),
        ).toStrictEqual([pricingRef]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
