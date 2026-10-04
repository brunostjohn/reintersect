// @vitest-environment jsdom

import type { WebReferenceDetails } from "@reintersect/effect/schema";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { referenceDataContext, referenceFixtureData } from "./connectorRecordFixtures";
import WebCard from "./WebCard.svelte";

const uiStubs = vi.hoisted(() => {
  const create = async () => {
    const { referenceUiStub } = await import(
      "#svelte/nodes/externalReference/__test__/referenceUiStub.ts"
    );

    return { ...(await referenceUiStub(() => false)), syncShimmerPhase: () => undefined };
  };
  const cache: { stubs?: Promise<Awaited<ReturnType<typeof create>>> } = {};

  return () => (cache.stubs ??= Promise.resolve(create()));
});

vi.mock("@reintersect/ui/utils", async (importOriginal) => {
  const { cn, mergeProps } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), cn, mergeProps };
});
vi.mock("@reintersect/ui/attachments", async (importOriginal) => {
  const { syncShimmerPhase } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), syncShimmerPhase };
});
vi.mock("@reintersect/ui/isMobile", async (importOriginal) => {
  const { useIsPhone } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), useIsPhone };
});

const mounted: Array<ReturnType<typeof mount>> = [];

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
});

const page: WebReferenceDetails = {
  provider: "web",
  kind: "page",
  identifier: "https://example.com/blog/launch",
  url: "https://example.com/blog/launch",
  title: "We launched the composer",
  description: "Drafts now survive a flaky connection.",
  webPageId: "page_1",
  host: "example.com",
  siteName: "Example Blog",
  ogType: "article",
  publishedAt: null,
  author: null,
  lang: "en",
  contentType: "text/html",
  canonicalUrl: null,
  finalUrl: null,
  image: { key: "og/page_1.png", width: 1200, height: 630 },
  favicon: null,
  crawlStatus: "ready",
  failure: null,
  fetchedAt: "2026-09-24T09:00:00.000Z",
};

const withImages = () =>
  referenceDataContext(referenceFixtureData(() => ({ orgId: "workspace-1" })));

const render = (web: WebReferenceDetails, context: Map<unknown, unknown> = withImages()) => {
  const target = document.createElement("div");
  document.body.append(target);
  mounted.push(mount(WebCard, { target, props: { web }, context }));
  flushSync();

  return target;
};

describe("WebCard", () => {
  it("renders a failed crawl as a plain link", () => {
    const target = render({ ...page, crawlStatus: "failed", failure: "timeout" });

    expect(target.textContent).toContain("Example Blog");
    expect(target.textContent).toContain("example.com/blog/launch");
    expect(target.textContent).not.toContain("We launched the composer");
    expect(target.textContent).not.toContain("Drafts now survive");
    expect(target.querySelector("[data-layout]")).toBeNull();
    expect(target.querySelector("a")?.getAttribute("href")).toBe(page.url);
    expect(target.querySelector("a")?.textContent).toContain("Open link");
  });

  it("puts a wide image on top as a hero", () => {
    const target = render(page);
    const image = target.querySelector("[data-layout]");

    expect(image?.getAttribute("data-layout")).toBe("hero");
    expect(image?.compareDocumentPosition(target.querySelector("p") as Node)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(target.querySelector("img")?.getAttribute("loading")).toBeNull();
  });

  it("puts a narrow image beside the title as a thumbnail", () => {
    const target = render({ ...page, image: { key: "og/square.png", width: 400, height: 400 } });

    expect(target.querySelector("[data-layout]")?.getAttribute("data-layout")).toBe("thumb");
    expect(target.textContent).toContain("Drafts now survive");
  });

  it("shows no image while the crawl is pending", () => {
    const target = render({ ...page, crawlStatus: "pending" });

    expect(target.querySelector("[data-layout]")).toBeNull();
    expect(target.querySelector(".shimmer")?.textContent).toContain("We launched the composer");
  });

  it("shows no image without an image URL resolver", () => {
    const target = render(page, new Map());

    expect(target.querySelector("[data-layout]")).toBeNull();
    expect(target.querySelector("img")).toBeNull();
    expect(target.textContent).toContain("We launched the composer");
  });

  it("collapses the image box when the image fails", () => {
    const target = render(page);

    target.querySelector("img")?.dispatchEvent(new Event("error"));
    flushSync();

    expect(target.querySelector("[data-layout]")).toBeNull();
  });
});
