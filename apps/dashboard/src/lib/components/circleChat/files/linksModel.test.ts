import type { CircleChatLinkRow } from "@reintersect/zero";
import type { LinkRowSource, LinkShareSource } from "./linksModel";
import { connectorResourceRefDetails } from "@reintersect/effect/schema";
import { Option } from "effect";
import { describe, expect, expectTypeOf, it } from "vitest";
import { actorRow } from "$lib/story/chatPlayground/chatRowFixtures";
import { filesGroupOf } from "./filesGroups";
import { linkBrand, linkItem } from "./linksModel";

const CONTEXT = { viewerId: "member-theo", teamSlug: "launch" };

const NOW = Date.UTC(2026, 9, 12, 9, 0);

const MINUTE_MS = 60_000;

const ADA = { id: "ada", name: "Ada Okafor", kind: "member" } as const;

const KAI = { id: "kai", name: "Kai Brennan", kind: "member" } as const;

const PRICING_URL = "https://docs.stripe.com/billing/subscriptions/trials";

const PRICING_REF = `web:${PRICING_URL}`;

const FIGMA_URL = "https://www.figma.com/design/k3Yp2/Pricing-page";

const FIGMA_REF = `web:${FIGMA_URL}`;

interface ShareOptions {
  readonly id: string;
  readonly url: string;
  readonly externalRef: string;
  readonly person: typeof ADA | typeof KAI;
  readonly minutes: number;
  readonly postId?: string;
  readonly why?: string;
  readonly siteName?: string;
  readonly title?: string;
}

const share = ({
  id,
  url,
  externalRef,
  person,
  minutes,
  postId,
  why,
  siteName,
  title = "",
}: ShareOptions): LinkRowSource => {
  const createdAt = NOW - minutes * MINUTE_MS;
  const details = connectorResourceRefDetails({ provider: "Web", externalRef, url });

  return {
    id: `share-${id}`,
    externalRef,
    createdAt,
    replyId: `message-${id}`,
    postId: postId ?? null,
    resource: {
      provider: "Web",
      url,
      title,
      details: siteName === undefined ? details : { ...details, siteName },
    },
    reply: {
      id: `message-${id}`,
      createdAt,
      authorId: `member-${person.id}`,
      author: actorRow(person),
      referenceContexts: why === undefined ? [] : [{ externalRef, line: why }],
    },
    post:
      postId === undefined
        ? null
        : {
            id: postId,
            createdAt,
            authorId: `member-${person.id}`,
            author: actorRow(person),
            card: { titleText: "Drop the annual toggle", titleSource: "machine" },
            referenceContexts: [],
          },
  };
};

const LATEST = share({
  id: "latest",
  url: PRICING_URL,
  externalRef: PRICING_REF,
  person: KAI,
  minutes: 5,
  postId: "post-pricing",
  why: "Trials start without a card.",
  siteName: "Stripe Docs",
  title: "Use trial periods on subscriptions",
});

const EARLIEST = share({
  id: "earliest",
  url: PRICING_URL,
  externalRef: PRICING_REF,
  person: ADA,
  minutes: 90,
  why: "Explains the trial rules.",
  siteName: "Stripe Docs",
  title: "Use trial periods on subscriptions",
});

const FIGMA = share({
  id: "figma",
  url: FIGMA_URL,
  externalRef: FIGMA_REF,
  person: ADA,
  minutes: 20,
  title: "Pricing page, v4",
});

const UNTITLED = share({
  id: "untitled",
  url: "https://box.com/s/launch-assets",
  externalRef: "web:https://box.com/s/launch-assets",
  person: ADA,
  minutes: 40,
});

const sibling = ({ resource: _resource, ...row }: LinkRowSource): LinkShareSource => row;

const withSiblings = (row: LinkRowSource, siblings: ReadonlyArray<LinkRowSource>) => ({
  ...row,
  resource:
    row.resource == null ? row.resource : { ...row.resource, occurrences: siblings.map(sibling) },
});

const item = (row: LinkRowSource) => Option.getOrUndefined(linkItem(row, CONTEXT));

describe("link sources", () => {
  it("accepts the links query rows", () => {
    expectTypeOf<CircleChatLinkRow>().toMatchTypeOf<LinkRowSource>();
  });
});

describe("linkItem", () => {
  it("describes its own share and lists every share of the link newest first", () => {
    const earliest = item(withSiblings(EARLIEST, [LATEST, EARLIEST]));

    expect(earliest).toMatchObject({
      id: "share-earliest",
      externalRef: PRICING_REF,
      site: "Stripe Docs",
      why: "Explains the trial rules.",
      sharedAt: NOW - 90 * MINUTE_MS,
      messageId: "message-earliest",
      place: { kind: "chat", messageId: "message-earliest" },
    });
    expect(earliest?.sharedBy.name).toBe("Ada Okafor");
    expect(earliest?.shares.map(({ id }) => id)).toStrictEqual(["share-latest", "share-earliest"]);
    expect(earliest?.shares[1]?.why).toBe("Explains the trial rules.");
  });

  it("names the conversation a filed share sits in", () => {
    expect(item(withSiblings(LATEST, [LATEST, EARLIEST]))).toMatchObject({
      id: "share-latest",
      place: { kind: "conversation", postId: "post-pricing", title: "Drop the annual toggle" },
    });
  });

  it("keeps its own share when the other shares haven't synced yet", () => {
    expect(item(FIGMA)?.shares.map(({ id }) => id)).toStrictEqual(["share-figma"]);
    expect(item(withSiblings(EARLIEST, [LATEST]))?.shares.map(({ id }) => id)).toStrictEqual([
      "share-latest",
      "share-earliest",
    ]);
  });

  it("falls back to the host for the site and the bare URL for the title", () => {
    expect(item(UNTITLED)).toMatchObject({
      site: "box.com",
      title: "box.com/s/launch-assets",
      brand: "web",
    });
    expect(item(FIGMA)).toMatchObject({ brand: "figma", why: null });
  });

  it("skips a share whose record has not synced to the reader yet", () => {
    expect(linkItem({ ...UNTITLED, resource: undefined }, CONTEXT)).toStrictEqual(Option.none());
  });
});

describe("linkBrand", () => {
  it.each([
    [{ provider: "Github", url: "https://github.com/reintersect/reintersect/pull/1" }, "github"],
    [{ provider: "Linear", url: "https://linear.app/reintersect/issue/REI-1" }, "linear"],
    [{ provider: "Web", url: "https://www.figma.com/file/abc" }, "figma"],
    [{ provider: "Web", url: "https://youtu.be/abc" }, "youtube"],
    [{ provider: "Web", url: "https://m.youtube.com/watch?v=abc" }, "youtube"],
    [{ provider: "Web", url: "https://twitter.com/someone/status/1" }, "x"],
    [{ provider: "Web", url: "https://x.com/someone/status/1" }, "x"],
    [{ provider: "Web", url: "https://box.com/files" }, "web"],
    [{ provider: "Web", url: "https://notfigma.com" }, "web"],
  ])("brands %o as %s", (resource, brand) => {
    expect(linkBrand(resource)).toBe(brand);
  });
});

describe("link groups", () => {
  it("groups each share under its own conversation, or the chat when unfiled", () => {
    const groupOf = (row: LinkRowSource) =>
      Option.map(linkItem(row, CONTEXT), (link) =>
        filesGroupOf(link, { grouping: "conversation", now: NOW }),
      ).pipe(
        Option.map(({ key }) => key),
        Option.getOrNull,
      );

    expect([LATEST, FIGMA, EARLIEST].map(groupOf)).toStrictEqual([
      "place:post-pricing",
      "place:chat",
      "place:chat",
    ]);
  });
});
