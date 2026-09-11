import { cleanup, render } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import SiteHead from "./SiteHead.svelte";

const head = <Element extends globalThis.Element>(selector: string) =>
  document.head.querySelectorAll<Element>(selector);

const content = (selector: string) =>
  document.head.querySelector<HTMLMetaElement>(selector)?.content;

afterEach(() => {
  cleanup();
  document.head.replaceChildren();
});

describe("SiteHead", () => {
  it("emits the indexable homepage head", () => {
    render(SiteHead, { props: { pathname: "/", status: 200 } });

    expect(head('link[rel="canonical"][href="https://reintersect.com/"]')).toHaveLength(1);
    expect(content('meta[property="og:image"]')).toMatch(
      /^https:\/\/reintersect\.com\/homepage-og\.png/,
    );
    expect(head('meta[property="og:locale"][content="en_US"]')).toHaveLength(1);
    expect(content('meta[name="robots"]')).toBe(
      "index,follow,max-snippet:-1,max-image-preview:large,max-video-preview:-1",
    );
    expect(head('link[rel="preload"][as="font"]')).toHaveLength(1);
    expect(head('link[rel="alternate"][type="text/markdown"]')).toHaveLength(1);
    expect(head('link[rel="describedby"][href="/llms.txt"]')).toHaveLength(1);
  });

  it("publishes exactly one organization graph", () => {
    render(SiteHead, { props: { pathname: "/", status: 200 } });

    const scripts = head<HTMLScriptElement>('script[type="application/ld+json"]');
    expect(scripts).toHaveLength(1);

    const schemas = JSON.parse(scripts[0]?.textContent ?? "");
    expect(schemas).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ "@context": "https://schema.org", "@type": "Organization" }),
        expect.objectContaining({ "@context": "https://schema.org", "@type": "WebSite" }),
      ]),
    );
  });

  it("keeps an error route out of the index and off the answer engines", () => {
    render(SiteHead, { props: { pathname: "/missing", status: 404 } });

    expect(content('meta[name="robots"]')).toBe("noindex,nofollow");
    expect(head('link[rel="canonical"]')).toHaveLength(0);
    expect(head('script[type="application/ld+json"]')).toHaveLength(0);
    expect(head('link[rel="alternate"][type="text/markdown"]')).toHaveLength(0);
    expect(head('link[rel="preload"][as="font"]')).toHaveLength(1);
  });
});
