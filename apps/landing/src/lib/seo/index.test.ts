import { describe, expect, it } from "vitest";
import { FAILED_COPY, MISSING_COPY } from "$lib/components/error/copy";
import {
  errorMetaTags,
  HOMEPAGE_DESCRIPTION,
  HOMEPAGE_META_TAGS,
  HOMEPAGE_TITLE,
  HOMEPAGE_URL,
  ORGANIZATION_DESCRIPTION,
  SITE_JSON_LD,
  SITE_URL,
} from "./index";

const ogImage = HOMEPAGE_META_TAGS.openGraph?.images?.[0];
const ogImageAlt = ogImage?.alt ?? "";

const contractedCopy = {
  "homepage title": HOMEPAGE_TITLE,
  "homepage description": HOMEPAGE_DESCRIPTION,
  "organization description": ORGANIZATION_DESCRIPTION,
  "open graph image alt": ogImageAlt,
};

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

describe("landing copy contract", () => {
  it("keeps the title inside the SERP budget", () => {
    expect(HOMEPAGE_TITLE.length).toBeLessThanOrEqual(60);
  });

  it("keeps the description inside the SERP budget", () => {
    expect(HOMEPAGE_DESCRIPTION.length).toBeGreaterThanOrEqual(120);
    expect(HOMEPAGE_DESCRIPTION.length).toBeLessThanOrEqual(160);
  });

  it.each(Object.entries(contractedCopy))("uses no en or em dash in the %s", (_label, copy) => {
    expect(copy).not.toMatch(/[–—]/);
  });

  it.each(Object.entries(contractedCopy))("uses no banned wording in the %s", (_label, copy) => {
    for (const phrase of bannedPhrases) {
      expect(copy).not.toMatch(new RegExp(`\\b${phrase}\\b`, "i"));
    }
  });
});

describe("homepage meta tags", () => {
  it("points the canonical at the homepage", () => {
    expect(HOMEPAGE_META_TAGS.canonical).toBe(HOMEPAGE_URL);
  });

  it("serves an absolute sharing image", () => {
    expect(ogImage?.url.startsWith(SITE_URL)).toBe(true);
    expect(HOMEPAGE_META_TAGS.twitter?.image).toBe(ogImage?.url);
  });
});

describe("site JSON-LD", () => {
  it("declares one organization anchored on the homepage", () => {
    const organizations = SITE_JSON_LD.filter((entry) => entry["@type"] === "Organization");

    expect(organizations).toHaveLength(1);
    expect(organizations[0]?.url).toBe(HOMEPAGE_URL);
  });

  it("declares one website", () => {
    expect(SITE_JSON_LD.filter((entry) => entry["@type"] === "WebSite")).toHaveLength(1);
  });
});

describe("errorMetaTags", () => {
  it("keeps the missing page out of the index", () => {
    const missing = errorMetaTags(404);

    expect(missing.robots).toBe("noindex,nofollow");
    expect(Object.hasOwn(missing, "canonical")).toBe(false);
    expect(missing.title).toContain(MISSING_COPY.headline);
  });

  it("titles the failure page with its own headline", () => {
    expect(errorMetaTags(500).title).toContain(FAILED_COPY.headline);
  });
});
