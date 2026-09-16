import { describe, expect, it } from "vitest";
import { CHAPTERS } from "$lib/components/homepage/chapters";
import { FEATURES } from "$lib/components/homepage/features";
import {
  HOMEPAGE_MARKDOWN_URL,
  HOMEPAGE_TITLE,
  HOMEPAGE_URL,
  ORGANIZATION_DESCRIPTION,
} from "./index";
import { renderHomepageMarkdown, renderLlmsTxt } from "./markdown";

const TESTIMONIAL_QUOTE =
  "We recently grew our team from 3 to 7. I used to spend half my day making sure everyone was on the same page. Once we moved to Reintersect, I got my full days back.";

const fixtureCopy = ["Fathom", "Sam Rivera", "Leo Park"];

const renderedDocuments = {
  "homepage markdown": renderHomepageMarkdown(),
  "llms.txt": renderLlmsTxt(),
};

describe.each(Object.entries(renderedDocuments))("%s", (_label, body) => {
  it("names the site the way the head does", () => {
    expect(body).toContain(HOMEPAGE_TITLE);
    expect(body).toContain(ORGANIZATION_DESCRIPTION);
  });

  it("points at the canonical homepage", () => {
    expect(body).toContain(HOMEPAGE_URL);
  });

  it.each(fixtureCopy)("keeps the demo workspace and its full names out: %s", (phrase) => {
    expect(body.toLowerCase()).not.toContain(phrase.toLowerCase());
  });

  it("uses no en or em dash", () => {
    expect(body).not.toMatch(/[–—]/);
  });

  it("ends with a single trailing newline", () => {
    expect(body.endsWith("\n")).toBe(true);
    expect(body.endsWith("\n\n")).toBe(false);
  });
});

describe("homepage markdown", () => {
  const body = renderHomepageMarkdown();

  it("sends the reader to the page for the core experience", () => {
    expect(body).toContain(`open <${HOMEPAGE_URL}> to watch them`);
  });

  it("narrates the opening demonstration", () => {
    expect(body).toContain(
      "Screen reader narration of the opening demonstration: A conversation, its Decision, and the completed agent work stay together in Reintersect.",
    );
  });

  it.each([...CHAPTERS])("carries the $label chapter with its narration", (chapter) => {
    expect(body).toContain(`## ${chapter.title}`);
    expect(body).toContain(chapter.introduction);
    expect(body).toContain(
      `Screen reader narration of the ${chapter.label} demonstration: ${chapter.description}`,
    );
  });

  it.each([...FEATURES])("carries the $id card in full", (feature) => {
    expect(body).toContain(`### ${feature.title}`);
    expect(body).toContain(feature.summary);
    expect(body).toContain(feature.detail);
  });

  it("quotes the customer verbatim", () => {
    expect(body).toContain(TESTIMONIAL_QUOTE);
    expect(body).toContain("Konstantin Wohlwend, Founder & CEO of Hexclave (YC S24).");
  });

  it("closes on the supporting section and the contact details", () => {
    expect(body).toContain("## The rest of Reintersect.");
    expect(body).toContain("## Contact");
    expect(body).toContain("- Email: hello@reintersect.com");
    expect(body).toContain("Made by humans, together. With unreasonable care.");
  });

  it("is served from a path that never mentions index", () => {
    expect(HOMEPAGE_MARKDOWN_URL).toBe("https://reintersect.com/agents/homepage-2026-09.md");
    expect(HOMEPAGE_MARKDOWN_URL).not.toContain("index");
  });
});

describe("llms.txt", () => {
  const body = renderLlmsTxt();

  it("opens with the llmstxt.org shape", () => {
    expect(body.startsWith(`# Reintersect\n\n> ${ORGANIZATION_DESCRIPTION}\n`)).toBe(true);
  });

  it("links the homepage and its markdown alternate", () => {
    expect(body).toContain("## Pages");
    expect(body).toContain(`- [Homepage](${HOMEPAGE_URL}): `);
    expect(body).toContain(`- [Homepage as Markdown](${HOMEPAGE_MARKDOWN_URL}): `);
    expect(body).not.toContain("index.md");
  });

  it("names the homepage as the core experience", () => {
    expect(body).toContain("The core experience");
  });
});
