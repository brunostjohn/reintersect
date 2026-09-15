import { afterEach, describe, expect, it, vi } from "vitest";
import { MarkdownParser } from "./markdownParser";
import { MarkdownRenderer } from "./markdownRenderer.svelte";

afterEach(() => vi.restoreAllMocks());

describe("MarkdownRenderer server initialization", () => {
  it("selects full-source fallback without parsing giant content or requiring browser globals", () => {
    const parse = vi.spyOn(MarkdownParser.prototype, "parse");
    const source = "Full preserved source ".repeat(2000);
    const renderer = new MarkdownRenderer(source);

    renderer.update(source);

    expect(globalThis.Worker).toBeUndefined();
    expect(parse).not.toHaveBeenCalled();
    expect(renderer.fallback).toBe(true);
    expect(renderer.blocks).toEqual([]);

    renderer.dispose();
  });
});
