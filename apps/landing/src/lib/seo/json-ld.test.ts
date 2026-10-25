import { describe, expect, it } from "vitest";
import { ABOUT_COPY } from "$lib/copy/about";
import { FAQ_COPY } from "$lib/copy/home";
import { SITE_META } from "$lib/copy/site";
import {
  ABOUT_JSON_LD,
  COMPARE_SLACK_JSON_LD,
  COMPARE_SLACK_WEB_PAGE_JSON_LD,
  FAQ_PAGE_JSON_LD,
  HOME_JSON_LD,
  INTEGRATIONS_COLLECTION_PAGE_JSON_LD,
  INTEGRATIONS_JSON_LD,
  ORGANIZATION_JSON_LD,
  personJsonLd,
} from "./json-ld";
import { COMPARE_SLACK_PAGE, HOME_PAGE, INTEGRATIONS_PAGE } from "./pages";

const typesOf = (graph: readonly { "@type": string }[]) => graph.map((node) => node["@type"]);

describe("organization", () => {
  it("quotes the one-sentence definition", () => {
    expect(ORGANIZATION_JSON_LD.description).toBe(SITE_META.organizationDescription);
  });

  it("links the footer's social profiles", () => {
    expect(ORGANIZATION_JSON_LD.sameAs).toEqual([
      "https://x.com/reintersect",
      "https://linkedin.com/company/reintersect",
    ]);
  });

  it("anchors on the homepage", () => {
    expect(ORGANIZATION_JSON_LD.url).toBe(HOME_PAGE.url);
  });
});

describe("people", () => {
  it.each([...ABOUT_COPY.people])("describes $name as a Person without sameAs", (person) => {
    expect(personJsonLd(person)).toEqual(
      expect.objectContaining({
        "@type": "Person",
        "@id": `https://reintersect.com/about#${person.id}`,
        name: person.name,
        jobTitle: person.role,
        description: person.line,
        worksFor: { "@id": ORGANIZATION_JSON_LD["@id"] },
      }),
    );
    expect(Object.hasOwn(personJsonLd(person), "sameAs")).toBe(false);
  });
});

describe("FAQ page", () => {
  const questions = FAQ_PAGE_JSON_LD.mainEntity;

  it("carries every question in page order", () => {
    expect(questions.map((question) => question.name)).toEqual(
      FAQ_COPY.items.map((item) => item.question),
    );
  });

  it("flattens linked answers to their text", () => {
    expect(
      questions.find((question) => question.name === "How do we get in?")?.acceptedAnswer.text,
    ).toBe(
      "It's invite only while we onboard every team ourselves. Sign up to join the waitlist, or use a code from a teammate who's already in. You can also talk to us.",
    );
  });
});

describe("route graphs", () => {
  it("puts the FAQ on the homepage", () => {
    expect(typesOf(HOME_JSON_LD)).toEqual(["Organization", "WebSite", "FAQPage"]);
  });

  it("names the founders on the about page", () => {
    expect(typesOf(ABOUT_JSON_LD)).toEqual([
      "Organization",
      "WebSite",
      ...ABOUT_COPY.people.map(() => "Person"),
    ]);
    expect(ABOUT_JSON_LD[0]).toEqual(
      expect.objectContaining({
        founder: [
          { "@id": "https://reintersect.com/about#fabia" },
          { "@id": "https://reintersect.com/about#bruno" },
          { "@id": "https://reintersect.com/about#austin" },
        ],
      }),
    );
  });

  it("describes the compare page as a web page of the site", () => {
    expect(typesOf(COMPARE_SLACK_JSON_LD)).toEqual(["Organization", "WebSite", "WebPage"]);
    expect(COMPARE_SLACK_WEB_PAGE_JSON_LD).toEqual(
      expect.objectContaining({
        url: COMPARE_SLACK_PAGE.url,
        name: COMPARE_SLACK_PAGE.title,
        description: COMPARE_SLACK_PAGE.description,
      }),
    );
  });

  it("describes the integrations page as a collection page of the site", () => {
    expect(typesOf(INTEGRATIONS_JSON_LD)).toEqual(["Organization", "WebSite", "CollectionPage"]);
    expect(INTEGRATIONS_COLLECTION_PAGE_JSON_LD).toEqual(
      expect.objectContaining({
        "@id": "https://reintersect.com/integrations#webpage",
        url: INTEGRATIONS_PAGE.url,
        name: INTEGRATIONS_PAGE.title,
        description: INTEGRATIONS_PAGE.description,
        dateModified: INTEGRATIONS_PAGE.revision,
      }),
    );
  });
});
