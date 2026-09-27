import { describe, expect, it } from "@effect/vitest";
import { Array } from "effect";
import { utf8ByteLength } from "#assets/textCap";
import {
  sectionsText,
  WEB_PAGE_SECTION_MAX_BYTES,
  WEB_PAGE_SECTIONS_MAX,
  webPageSections,
} from "#webPages/sections";

const paragraph = (index: number, size = 900) =>
  `Heading ${index}\n${`Paragraph ${index} body. `
    .repeat(Math.ceil(size / 20))
    .slice(0, size)
    .trim()}`;

describe("webPageSections", () => {
  it("keeps a short page as one section labelled by its first line", () => {
    const sections = webPageSections("  Pricing  \nThe Team plan costs $96.\n\nBilled yearly.");

    expect(sections).toEqual([
      {
        index: 0,
        label: "Pricing",
        text: "Pricing  \nThe Team plan costs $96.\n\nBilled yearly.",
        charCount: 50,
      },
    ]);
  });

  it("groups paragraphs into sections of at most 4 KiB without splitting a paragraph", () => {
    const text = Array.join(
      Array.makeBy(12, (index) => paragraph(index)),
      "\n\n",
    );
    const sections = webPageSections(text);

    expect(sections.length).toBeGreaterThan(2);
    expect(
      Array.every(
        sections,
        (section) => utf8ByteLength(section.text) <= WEB_PAGE_SECTION_MAX_BYTES,
      ),
    ).toBe(true);
    expect(Array.map(sections, ({ label }) => label)[1]).toMatch(/^Heading \d+$/u);
    expect(
      Array.join(
        Array.map(sections, (section) => section.text),
        "\n\n",
      ),
    ).toBe(text);
  });

  it("labels a PDF page by its first line of text, not its page marker", () => {
    const sections = webPageSections("[page 1]\nShip the memory window\nBy Friday.");

    expect(sections).toEqual([
      expect.objectContaining({ index: 0, label: "Ship the memory window" }),
    ]);
  });

  it("cuts one oversized paragraph at a space and clips the label to 60 characters", () => {
    const sections = webPageSections("word ".repeat(2000));

    expect(sections.length).toBe(3);
    expect(sections[0]?.label).toHaveLength(59);
    expect(
      Array.every(
        sections,
        (section) => utf8ByteLength(section.text) <= WEB_PAGE_SECTION_MAX_BYTES,
      ),
    ).toBe(true);
  });

  it("falls back to a numbered label and caps the section count", () => {
    expect(webPageSections("")).toEqual([]);
    expect(webPageSections("x".repeat(WEB_PAGE_SECTION_MAX_BYTES * 450)).length).toBe(
      WEB_PAGE_SECTIONS_MAX,
    );
  });
});

describe("sectionsText", () => {
  it("marks every section with its number and label", () => {
    expect(
      sectionsText([
        { index: 0, label: "Intro", text: "Intro\nHello.", charCount: 12 },
        { index: 1, label: "Pricing", text: "Pricing\n$96.", charCount: 12 },
      ]),
    ).toBe("[section 1: Intro]\nIntro\nHello.\n\n[section 2: Pricing]\nPricing\n$96.");
  });
});
