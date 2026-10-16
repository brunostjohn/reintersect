import type { JSONContent } from "@tiptap/core";
import { render } from "svelte/server";
import { describe, expect, it, vi } from "vitest";
import BlockUiDataStoryHarness from "#svelte/nodes/blockUi/data/BlockUiDataStoryHarness.svelte";
import { node } from "#svelte/nodes/blockUi/data/storyNodes.ts";

vi.mock("#svelte/nodes/blockUi/data/chart/Chart.svelte", () => ({ default: vi.fn() }));

const html = (...content: ReadonlyArray<JSONContent>) =>
  render(BlockUiDataStoryHarness, { props: { content } }).body;

describe("Reference", () => {
  it("renders a recognised URL as a reference chip", () => {
    const body = html(
      node("uiReference", { url: "https://linear.app/acme/issue/ENG-1", display: "chip" }),
    );

    expect(body).toMatch(/data-type="externalReference"[^>]*data-provider="linear"/u);
    expect(body).toContain('data-identifier="ENG-1"');
  });

  it("downgrades a block request to a chip until its preview is ready", () => {
    const body = html(
      node("uiReference", { url: "https://linear.app/acme/issue/ENG-1", display: "block" }),
    );

    expect(body).toContain('data-display="chip"');
    expect(body).toMatch(/data-type="externalReference"[^>]*data-provider="linear"/u);
    expect(body).not.toContain('data-reference-block-state="placeholder"');
  });

  it("renders the link display as a plain external link", () => {
    const body = html(
      node("uiReference", { url: "https://docs.example.com/guides/deploying", display: "link" }),
    );

    expect(body).toMatch(/<a[^>]*href="https:\/\/docs.example.com\/guides\/deploying"/u);
    expect(body).toContain("docs.example.com/guides/deploying");
    expect(body).not.toContain('data-type="externalReference"');
  });
});
