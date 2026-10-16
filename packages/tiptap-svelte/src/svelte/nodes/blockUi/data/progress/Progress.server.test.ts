import type { JSONContent } from "@tiptap/core";
import { render } from "svelte/server";
import { describe, expect, it, vi } from "vitest";
import BlockUiDataStoryHarness from "#svelte/nodes/blockUi/data/BlockUiDataStoryHarness.svelte";
import { node } from "#svelte/nodes/blockUi/data/storyNodes.ts";

vi.mock("#svelte/nodes/blockUi/data/chart/Chart.svelte", () => ({ default: vi.fn() }));

const html = (...content: ReadonlyArray<JSONContent>) =>
  render(BlockUiDataStoryHarness, { props: { content } }).body.replace(/<!--[\s\S]*?-->/gu, "");

describe("Progress", () => {
  it("exposes progressbar semantics with a derived percentage", () => {
    const body = html(node("uiProgress", { label: "Migration", value: 64 }));

    expect(body).toContain('role="progressbar"');
    expect(body).toContain('aria-valuenow="64"');
    expect(body).toContain('aria-valuetext="64%"');
    expect(body).toContain(">64%<");
    expect(body).toContain("width: 64%");
  });

  it("derives the text from the value, the max and the unit", () => {
    const body = html(node("uiProgress", { label: "Rollout", value: 3, max: 12, unit: "regions" }));

    expect(body).toContain(">3 of 12 regions<");
    expect(body).toContain('aria-valuetext="3 of 12 regions, 25%"');
    expect(body).toContain('aria-valuemax="12"');
    expect(body).toContain("width: 25%");
  });

  it("falls back to a generic name and never carries a tone", () => {
    const body = html(node("uiProgress", { value: 40 }));

    expect(body).toContain('aria-label="Progress"');
    expect(body).toContain("bg-muted-foreground");
    expect(body).not.toContain("bg-destructive");
  });
});
