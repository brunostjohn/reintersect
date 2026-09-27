import type { AnyAgentMdxTagMeta } from "./types";
import { describe, expect, it } from "vitest";
import { AGENT_MDX_CATALOG } from "./catalog";
import { AGENT_RICH_RESPONSES_PROMPT } from "./componentIndex";

const CATALOG: readonly AnyAgentMdxTagMeta[] = AGENT_MDX_CATALOG;
const TAG_NAMES = CATALOG.map(({ name }) => name);
const DOCUMENTED = new Set(["Mention", "Cite"]);

describe("AGENT_RICH_RESPONSES_PROMPT", () => {
  it("indexes every top-level tag exactly once and folds children into their parent line", () => {
    for (const meta of CATALOG) {
      const occurrences = AGENT_RICH_RESPONSES_PROMPT.split(`\n- ${meta.name} (`).length - 1;

      if (meta.parent !== undefined || DOCUMENTED.has(meta.name)) {
        expect(occurrences).toBe(0);
      } else {
        expect(occurrences).toBe(1);
      }
    }

    expect(AGENT_RICH_RESPONSES_PROMPT).toContain("- Steps (block; uses: Step)");
    expect(AGENT_RICH_RESPONSES_PROMPT).toContain("- Comparison (block; uses: Card)");
  });

  it("documents Mention and Cite in full and the other tags only by index line", () => {
    for (const meta of CATALOG) {
      if (DOCUMENTED.has(meta.name)) {
        expect(AGENT_RICH_RESPONSES_PROMPT).toContain(`#### ${meta.name} (`);
        expect(AGENT_RICH_RESPONSES_PROMPT).toContain(meta.example);
        expect(AGENT_RICH_RESPONSES_PROMPT).toContain(meta.whenToUse);
      } else if (!meta.selfClosing) {
        expect(AGENT_RICH_RESPONSES_PROMPT).not.toContain(meta.example);
        expect(AGENT_RICH_RESPONSES_PROMPT).not.toContain(meta.whenToUse);
      }
    }
  });

  it("teaches the lookup tool, the mechanics, and the restraint rules", () => {
    expect(AGENT_RICH_RESPONSES_PROMPT).toContain("call GetComponentDetails with every name");
    expect(AGENT_RICH_RESPONSES_PROMPT).toContain("PascalCase");
    expect(AGENT_RICH_RESPONSES_PROMPT).toContain("Never wrap a tag in backticks");
    expect(AGENT_RICH_RESPONSES_PROMPT).toContain("absolute https");
    expect(AGENT_RICH_RESPONSES_PROMPT).toContain("Composition and restraint");
  });

  it("forbids source sections and bare links in favour of Cite and Mention", () => {
    expect(AGENT_RICH_RESPONSES_PROMPT).toContain(
      "Never write a Sources, References, Links, or Further reading section",
    );
    expect(AGENT_RICH_RESPONSES_PROMPT).toContain("Cite tag straight after the sentence");
    expect(AGENT_RICH_RESPONSES_PROMPT).toContain("Mention tags, never with links");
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
      expect(AGENT_RICH_RESPONSES_PROMPT).toContain(marker);
    }
  });

  it("never mentions a capitalized tag outside the catalog and contains no code fences", () => {
    for (const [, tagName] of AGENT_RICH_RESPONSES_PROMPT.matchAll(/<([A-Z][A-Za-z0-9]*)/g)) {
      expect(TAG_NAMES).toContain(tagName);
    }
    expect(AGENT_RICH_RESPONSES_PROMPT).not.toContain("```");
  });

  it("stays under 7,800 characters with the video and asset reference tags", () => {
    expect(AGENT_RICH_RESPONSES_PROMPT.length).toBeLessThan(7800);
  });
});
