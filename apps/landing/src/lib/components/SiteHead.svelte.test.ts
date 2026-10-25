import { cleanup, render } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import { ABOUT_PAGE, COMPARE_SLACK_PAGE, HOME_PAGE } from "$lib/seo";
import SiteHead from "./SiteHead.svelte";

const head = <Element extends globalThis.Element>(selector: string) =>
  document.head.querySelectorAll<Element>(selector);

const content = (selector: string) =>
  document.head.querySelector<HTMLMetaElement>(selector)?.content;

const jsonLdTypes = () => {
  const scripts = head<HTMLScriptElement>('script[type="application/ld+json"]');
  const schemas: { "@context": string; "@type": string }[] = JSON.parse(
    scripts[0]?.textContent ?? "[]",
  );

  return { count: scripts.length, schemas, types: schemas.map((schema) => schema["@type"]) };
};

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
    expect(
      head(`link[rel="alternate"][type="text/markdown"][href="${HOME_PAGE.markdownUrl}"]`),
    ).toHaveLength(1);
    expect(head('link[rel="describedby"][href="/llms.txt"]')).toHaveLength(1);
  });

  it("publishes exactly one graph with the FAQ on the homepage", () => {
    render(SiteHead, { props: { pathname: "/", status: 200 } });

    const { count, schemas, types } = jsonLdTypes();

    expect(count).toBe(1);
    expect(types).toEqual(["Organization", "WebSite", "FAQPage"]);
    expect(schemas.every((schema) => schema["@context"] === "https://schema.org")).toBe(true);
  });

  it("indexes the about page with its founders", () => {
    render(SiteHead, { props: { pathname: "/about", status: 200 } });

    expect(document.title).toBe(ABOUT_PAGE.title);
    expect(head(`link[rel="canonical"][href="${ABOUT_PAGE.url}"]`)).toHaveLength(1);
    expect(content('meta[name="robots"]')).toMatch(/^index,follow/);
    expect(content('meta[property="og:url"]')).toBe(ABOUT_PAGE.url);
    expect(
      head(`link[rel="alternate"][type="text/markdown"][href="${ABOUT_PAGE.markdownUrl}"]`),
    ).toHaveLength(1);
    expect(jsonLdTypes().types).toEqual(["Organization", "WebSite", "Person", "Person", "Person"]);
  });

  it("indexes the Slack comparison as a web page", () => {
    render(SiteHead, { props: { pathname: "/compare/slack", status: 200 } });

    expect(document.title).toBe(COMPARE_SLACK_PAGE.title);
    expect(head(`link[rel="canonical"][href="${COMPARE_SLACK_PAGE.url}"]`)).toHaveLength(1);
    expect(content('meta[name="robots"]')).toMatch(/^index,follow/);
    expect(
      head(`link[rel="alternate"][type="text/markdown"][href="${COMPARE_SLACK_PAGE.markdownUrl}"]`),
    ).toHaveLength(1);
    expect(jsonLdTypes().types).toEqual(["Organization", "WebSite", "WebPage"]);
  });

  it("keeps an unlisted successful route out of the index", () => {
    render(SiteHead, { props: { pathname: "/__og", status: 200 } });

    expect(content('meta[name="robots"]')).toBe("noindex,nofollow");
    expect(head('link[rel="canonical"]')).toHaveLength(0);
    expect(head('script[type="application/ld+json"]')).toHaveLength(0);
  });

  it("keeps an error route out of the index and off the answer engines", () => {
    render(SiteHead, { props: { pathname: "/missing", status: 404 } });

    expect(content('meta[name="robots"]')).toBe("noindex,nofollow");
    expect(head('link[rel="canonical"]')).toHaveLength(0);
    expect(head('script[type="application/ld+json"]')).toHaveLength(0);
    expect(head('link[rel="alternate"][type="text/markdown"]')).toHaveLength(0);
    expect(head('link[rel="preload"][as="font"]')).toHaveLength(1);
  });

  it("keeps a failing listed route out of the index", () => {
    render(SiteHead, { props: { pathname: "/about", status: 500 } });

    expect(content('meta[name="robots"]')).toBe("noindex,nofollow");
    expect(head('link[rel="canonical"]')).toHaveLength(0);
  });
});
