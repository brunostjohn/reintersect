import { describe, expect, it } from "vitest";
import { ABOUT_COPY } from "$lib/copy/about";
import { COMPARE_COPY } from "$lib/copy/compare";
import { DESKTOP_COPY } from "$lib/copy/desktop";
import { INTEGRATIONS_COPY } from "$lib/copy/integrations";
import { SITE_META } from "$lib/copy/site";
import {
  ABOUT_PAGE,
  COMPARE_SLACK_PAGE,
  DESKTOP_PAGE,
  errorMetaTags,
  HOME_PAGE,
  HOMEPAGE_CONTENT_REVISION,
  INTEGRATIONS_PAGE,
  pageMetaTags,
  routeHead,
  SEO_PAGES,
  SHARE_IMAGE,
  SITE_URL,
} from "./index";

const bannedPhrases = [
  "proposal",
  "the work",
  "lands",
  "land",
  "meeting",
  "batch",
  "evidence",
  "directly",
];

const contractedCopy = {
  "homepage title": HOME_PAGE.title,
  "homepage description": HOME_PAGE.description,
  "about title": ABOUT_PAGE.title,
  "about description": ABOUT_PAGE.description,
  "compare title": COMPARE_SLACK_PAGE.title,
  "compare description": COMPARE_SLACK_PAGE.description,
  "integrations title": INTEGRATIONS_PAGE.title,
  "integrations description": INTEGRATIONS_PAGE.description,
  "desktop title": DESKTOP_PAGE.title,
  "desktop description": DESKTOP_PAGE.description,
  "organization description": SITE_META.organizationDescription,
  ...Object.fromEntries(
    SEO_PAGES.map((page) => [`${page.path} sharing image alt`, page.shareImage.alt]),
  ),
};

describe("landing copy contract", () => {
  it("pins the head copy to the copy table", () => {
    expect(HOME_PAGE.title).toBe("Reintersect - team chat built for agent speed");
    expect(HOME_PAGE.description).toBe(
      "Team chat that doesn't break down at agent speed. Talk the way you do now, and the decision doc, the recap, and the agent's prompt write themselves.",
    );
    expect(ABOUT_PAGE.title).toBe(ABOUT_COPY.title);
    expect(ABOUT_PAGE.description).toBe(ABOUT_COPY.description);
    expect(COMPARE_SLACK_PAGE.title).toBe(COMPARE_COPY.title);
    expect(COMPARE_SLACK_PAGE.description).toBe(COMPARE_COPY.description);
    expect(INTEGRATIONS_PAGE.title).toBe(INTEGRATIONS_COPY.title);
    expect(INTEGRATIONS_PAGE.description).toBe(INTEGRATIONS_COPY.description);
    expect(DESKTOP_PAGE.title).toBe(DESKTOP_COPY.title);
    expect(DESKTOP_PAGE.description).toBe(DESKTOP_COPY.description);
    expect(SHARE_IMAGE.alt).toBe(SITE_META.shareImageAlt);
  });

  it.each([...SEO_PAGES])("keeps $path inside the SERP budget", (page) => {
    expect(page.title.length).toBeLessThanOrEqual(60);
    expect(page.description.length).toBeGreaterThanOrEqual(120);
    expect(page.description.length).toBeLessThanOrEqual(160);
  });

  it.each(Object.entries(contractedCopy))("uses no en or em dash in the %s", (_label, copy) => {
    expect(copy).not.toMatch(/[\u2013\u2014]/);
  });

  it.each(Object.entries(contractedCopy))("uses no banned wording in the %s", (_label, copy) => {
    for (const phrase of bannedPhrases) {
      expect(copy).not.toMatch(new RegExp(`\\b${phrase}\\b`, "i"));
    }
  });
});

describe("pages", () => {
  it("lists the five indexable routes with absolute canonicals", () => {
    expect(SEO_PAGES.map((page) => page.url)).toEqual([
      "https://reintersect.com/",
      "https://reintersect.com/about",
      "https://reintersect.com/compare/slack",
      "https://reintersect.com/integrations",
      "https://reintersect.com/desktop",
    ]);
  });

  it("serves every markdown alternate from a dated path that never mentions index", () => {
    expect(SEO_PAGES.map((page) => page.markdownUrl)).toEqual([
      "https://reintersect.com/agents/homepage-2026-10.md",
      "https://reintersect.com/agents/about-2026-10.md",
      "https://reintersect.com/agents/compare-slack-2026-10.md",
      "https://reintersect.com/agents/integrations-2026-10.md",
      "https://reintersect.com/agents/desktop-2026-10.md",
    ]);
    for (const page of SEO_PAGES) expect(page.markdownUrl).not.toContain("index");
  });

  it("revises the homepage with the rebuild", () => {
    expect(HOMEPAGE_CONTENT_REVISION).toBe("2026-10-25T18:00:00Z");
    expect(HOME_PAGE.revision).toBe(HOMEPAGE_CONTENT_REVISION);
  });
});

describe("page meta tags", () => {
  it.each([...SEO_PAGES])("points the canonical of $path at itself", (page) => {
    const tags = pageMetaTags(page);

    expect(tags.canonical).toBe(page.url);
    expect(tags.openGraph.url).toBe(page.url);
  });

  it.each([...SEO_PAGES])("serves an absolute sharing image on $path", (page) => {
    const tags = pageMetaTags(page);
    const [image] = tags.openGraph.images;

    expect(image?.url.startsWith(SITE_URL)).toBe(true);
    expect(tags.twitter.image).toBe(image?.url);
    expect(tags.twitter.imageAlt).toBe(page.shareImage.alt);
  });

  it("gives every page its own sharing image", () => {
    const urls = SEO_PAGES.map((page) => page.shareImage.url);

    expect(new Set(urls).size).toBe(SEO_PAGES.length);
  });

  it.each([...SEO_PAGES])(
    "titles $path with the page first and the brand after a hyphen",
    (page) => {
      expect(page.title).toMatch(/^Reintersect( - | vs )|- Reintersect$/);
      expect(page.title).not.toMatch(/[|.]$/);
    },
  );
});

describe("routeHead", () => {
  it.each([...SEO_PAGES])("resolves $path with its markdown alternate", (page) => {
    const head = routeHead(page.path);

    expect(head?.metaTags.canonical).toBe(page.url);
    expect(head?.markdownUrl).toBe(page.markdownUrl);
  });

  it.each([
    "/missing",
    "/about/",
    "/__og",
    "/compare",
    "/integrations/",
    "/integrations/catalog.json",
  ])("leaves %s unresolved", (pathname) => {
    expect(routeHead(pathname)).toBeUndefined();
  });
});

describe("errorMetaTags", () => {
  it("keeps the missing page out of the index", () => {
    const missing = errorMetaTags(404);

    expect(missing.robots).toBe("noindex,nofollow");
    expect(Object.hasOwn(missing, "canonical")).toBe(false);
    expect(missing.title).toBe("These paths didn't cross - Reintersect");
  });

  it("titles the failure page with its own headline", () => {
    expect(errorMetaTags(500).title).toBe("This page didn't load - Reintersect");
  });
});
