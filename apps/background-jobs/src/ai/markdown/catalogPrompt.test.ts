import type { AnyAgentMdxTagMeta } from "./types";
import { describe, expect, it } from "vitest";
import { AGENT_INLINE_TAG_NAMES, AGENT_MDX_CATALOG } from "./catalog";
import { AGENT_MARKDOWN_CATALOG_PROMPT } from "./catalogPrompt";

const CATALOG: readonly AnyAgentMdxTagMeta[] = AGENT_MDX_CATALOG;
const TAG_NAMES = CATALOG.map(({ name }) => name);

describe("AGENT_MDX_CATALOG", () => {
  it("uses unique PascalCase tag names", () => {
    expect(new Set(TAG_NAMES).size).toBe(TAG_NAMES.length);

    for (const name of TAG_NAMES) {
      expect(name).toMatch(/^[A-Z][A-Za-z0-9]*$/);
    }
  });

  it("keeps every inline tag self-closing", () => {
    for (const meta of CATALOG) {
      if (meta.placement === "inline") {
        expect(meta.selfClosing).toBe(true);
        expect(AGENT_INLINE_TAG_NAMES).toContain(meta.name);
      }
    }
  });

  it("points every parent reference at a cataloged tag", () => {
    for (const meta of CATALOG) {
      if (meta.parent !== undefined) {
        expect(TAG_NAMES).toContain(meta.parent);
      }
    }
  });
});

describe("AGENT_MARKDOWN_CATALOG_PROMPT", () => {
  it("documents every cataloged tag with its example and attributes", () => {
    for (const meta of AGENT_MDX_CATALOG) {
      expect(AGENT_MARKDOWN_CATALOG_PROMPT).toContain(`${meta.name} (`);
      expect(AGENT_MARKDOWN_CATALOG_PROMPT).toContain(meta.example);
      expect(AGENT_MARKDOWN_CATALOG_PROMPT).toContain(meta.whenToUse);

      for (const [attribute, doc] of Object.entries(meta.propDescriptions)) {
        expect(AGENT_MARKDOWN_CATALOG_PROMPT).toContain(`- ${attribute}: ${doc}`);
      }
    }
  });

  it("teaches the component mechanics and restraint rules", () => {
    expect(AGENT_MARKDOWN_CATALOG_PROMPT).toContain("PascalCase");
    expect(AGENT_MARKDOWN_CATALOG_PROMPT).toContain("Never wrap a tag in backticks");
    expect(AGENT_MARKDOWN_CATALOG_PROMPT).toContain("absolute https");
    expect(AGENT_MARKDOWN_CATALOG_PROMPT).toContain("Composition and restraint");
  });

  it("teaches the native markdown surface", () => {
    for (const marker of [
      "[!NOTE]",
      "- [ ]",
      "mermaid",
      "$$display$$",
      "[^1]",
      ":Term:",
      "~sub~",
    ]) {
      expect(AGENT_MARKDOWN_CATALOG_PROMPT).toContain(marker);
    }
  });

  it("never mentions a capitalized tag outside the catalog", () => {
    const taughtTags = AGENT_MARKDOWN_CATALOG_PROMPT.matchAll(/<([A-Z][A-Za-z0-9]*)/g);

    for (const [, tagName] of taughtTags) {
      expect(TAG_NAMES).toContain(tagName);
    }
  });

  it("contains no code fences that would teach fenced tags", () => {
    expect(AGENT_MARKDOWN_CATALOG_PROMPT).not.toContain("```");
  });
});
