import type { SharedErrorKind, SharedErrorState, SharedErrorView } from "$lib/errorCopy";
import type { RecapProcessingStatus } from "$lib/recapEvents";
import { describe, expect, it } from "vitest";
import { sharedErrorCopy, sharedErrorState, sharedErrorView } from "$lib/errorCopy";
import { sharedErrorMeta } from "$lib/errorMeta";

const ORIGIN = "https://shared.reintersect.com";

const PATH = "/call/rcp4k2m9x7gone";

const metaFor = (view: SharedErrorView) => sharedErrorMeta({ view, origin: ORIGIN, path: PATH });

describe("sharedErrorState", () => {
  it.each<[number, SharedErrorKind | undefined, SharedErrorState]>([
    [404, "missing", "missing"],
    [404, undefined, "missing"],
    [400, undefined, "missing"],
    [503, "notReady", "notReady"],
    [503, "failed", "failed"],
    [503, undefined, "unexpected"],
    [500, undefined, "unexpected"],
  ])("reads status %i with kind %s as %s", (status, kind, state) => {
    expect(sharedErrorState(status, kind)).toBe(state);
  });
});

describe("sharedErrorView", () => {
  it.each<[SharedErrorState, RecapProcessingStatus | null, SharedErrorView]>([
    ["notReady", null, "notReady"],
    ["notReady", "transcribing", "notReady"],
    ["notReady", "summarizing", "notReady"],
    ["notReady", "ready", "notReady"],
    ["notReady", "failed", "writeFailed"],
    ["notReady", "skipped", "skipped"],
    ["missing", "failed", "missing"],
    ["failed", null, "failed"],
  ])("shows %s with processing status %s as %s", (state, status, view) => {
    expect(sharedErrorView(state, status)).toBe(view);
  });
});

describe("sharedErrorMeta", () => {
  it.each<[SharedErrorView, string, string]>([
    ["missing", "This recap isn't available", "/og/unavailable.png"],
    ["notReady", "This recap isn't ready yet", "/og/writing.png"],
    ["failed", "Couldn't load this recap", "/og/unavailable.png"],
    ["unexpected", "This page didn't load", "/og/unavailable.png"],
    ["writeFailed", "Couldn't write this recap", "/og/unavailable.png"],
    ["skipped", "This meeting has no recap", "/og/unavailable.png"],
  ])("gives %s a full, unindexed link preview", (view, title, imagePath) => {
    const meta = metaFor(view);
    const image = `${ORIGIN}${imagePath}`;

    expect(meta.title).toBe(`${title} | Reintersect`);
    expect(meta.robots).toBe("noindex, nofollow, noarchive");
    expect(meta.openGraph).toMatchObject({
      url: `${ORIGIN}${PATH}`,
      type: "website",
      siteName: "Reintersect",
      title,
      description: meta.description,
    });
    expect(meta.openGraph.images).toEqual([
      { url: image, width: 1200, height: 630, type: "image/png", alt: expect.any(String) },
    ]);
    expect(meta.twitter).toMatchObject({
      cardType: "summary_large_image",
      site: "@reintersect",
      title,
      description: meta.description,
      image,
    });
  });

  it("describes a missing recap without saying whether it expired or stopped being shared", () => {
    expect(metaFor("missing").description).toBe(sharedErrorCopy("missing").hint);
  });

  it("describes a recap that's still being written without the stay-on-this-page advice", () => {
    const { description } = metaFor("notReady");

    expect(description).not.toBe(sharedErrorCopy("notReady").hint);
    expect(description.length).toBeGreaterThan(0);
  });

  it("builds absolute image URLs from an origin with a trailing slash", () => {
    const meta = sharedErrorMeta({ view: "missing", origin: `${ORIGIN}/`, path: PATH });

    expect(meta.twitter.image).toBe(`${ORIGIN}/og/unavailable.png`);
    expect(meta.openGraph.url).toBe(`${ORIGIN}${PATH}`);
  });
});
