// @vitest-environment jsdom

import type { WebReferenceDetails } from "@reintersect/effect/schema";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import WebCard from "./WebCard.svelte";

vi.mock("@reintersect/ui", async () => {
  const { referenceUiStub } = await import(
    "#svelte/nodes/externalReference/__test__/referenceUiStub.ts"
  );

  return { ...(await referenceUiStub(() => false)), syncShimmerPhase: () => undefined };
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

const render = (web: WebReferenceDetails) => {
  const target = document.createElement("div");
  document.body.append(target);
  mounted.push(mount(WebCard, { target, props: { web } }));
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

  it("collapses the image box when the image fails", () => {
    const target = render(page);

    target.querySelector("img")?.dispatchEvent(new Event("error"));
    flushSync();

    expect(target.querySelector("[data-layout]")).toBeNull();
  });
});
