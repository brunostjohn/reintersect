import { describe, expect, it } from "vitest";
import { recapChromeWire } from "$lib/server/recapWireFixture";
import { recapMetaTags } from "./recapMeta";

const PAGE_URL = "https://shared.reintersect.com/call/rcp4k2m9x7shared";

const meta = () => recapMetaTags({ recap: recapChromeWire(), pageUrl: PAGE_URL });

describe("recapMetaTags", () => {
  it("points the canonical URL and every card at the recap's own page", () => {
    const tags = meta();

    expect(tags.canonical).toBe(PAGE_URL);
    expect(tags.robots).toBe("noindex, nofollow, noarchive");
    expect(tags.openGraph.type).toBe("article");
    expect(tags.openGraph.images).toEqual([
      expect.objectContaining({ url: `${PAGE_URL}/og.png`, width: 1200, height: 630 }),
    ]);
    expect(tags.twitter).toMatchObject({
      cardType: "summary_large_image",
      image: `${PAGE_URL}/og.png`,
    });
  });

  it("titles the page and its cards with the call title alone, never the circle", () => {
    const tags = meta();

    expect(tags.title).toBe("Importer launch plan | Reintersect");
    expect(tags.openGraph.title).toBe("Importer launch plan");
    expect(tags.twitter.title).toBe("Importer launch plan");
    expect(tags.openGraph.images[0]?.alt).not.toContain("Product");
  });

  it("names an untitled call after the workspace, never the conversation", () => {
    const wire = recapChromeWire();
    const tags = recapMetaTags({
      recap: { ...wire, call: { ...wire.call, title: null } },
      pageUrl: PAGE_URL,
    });

    expect(tags.title).toBe("Meeting with Acme | Reintersect");
    expect(tags.openGraph.title).not.toContain("Importer rollout");
  });

  it("keeps the description to the leading summary sentences", () => {
    const tags = meta();

    expect(tags.description.length).toBeLessThanOrEqual(200);
    expect(recapChromeWire().summary.overview.text).toContain(tags.description);
  });
});
