import { AGENT_MARKDOWN_EXTENSIONS } from "@reintersect/agent-markdown-svelte";
import { AGENT_RENDERED_MDX_TAGS } from "@reintersect/background-jobs/ai/markdown";
import { lex, parseBlocks, parseIncompleteMarkdown } from "svelte-streamdown";
import { describe, expect, it } from "vitest";
import { AGENT_MDX_COMPONENTS } from "./registry";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const collectMdxTagNames = (value: unknown): string[] => {
  if (Array.isArray(value)) return value.flatMap(collectMdxTagNames);
  if (!isRecord(value)) return [];

  const nested = Object.values(value).flatMap(collectMdxTagNames);

  return value.type === "mdx" ? [String(value.tagName), ...nested] : nested;
};

const tokenize = (markdown: string) =>
  parseBlocks(markdown, AGENT_MARKDOWN_EXTENSIONS)
    .map((block) => parseIncompleteMarkdown(block.trim()))
    .flatMap((block) => lex(block, AGENT_MARKDOWN_EXTENSIONS));

describe("AGENT_MDX_COMPONENTS", () => {
  it("registers a component for exactly the rendered tags", () => {
    const registered = Object.keys(AGENT_MDX_COMPONENTS).sort();
    const cataloged = AGENT_RENDERED_MDX_TAGS.map(({ name }) => name).sort();

    expect(registered).toEqual(cataloged);
  });

  it("tokenizes every rendered example into registered components", () => {
    for (const meta of AGENT_RENDERED_MDX_TAGS) {
      const tagNames = collectMdxTagNames(tokenize(meta.example));

      expect(tagNames).toContain(meta.name);

      for (const tagName of tagNames) {
        expect(Object.keys(AGENT_MDX_COMPONENTS)).toContain(tagName);
      }
    }
  });
});
