import type { JSONContent } from "@tiptap/core";
import { render } from "svelte/server";
import { describe, expect, it, vi } from "vitest";
import BlockUiDataStoryHarness from "#svelte/nodes/blockUi/data/BlockUiDataStoryHarness.svelte";
import { node } from "#svelte/nodes/blockUi/data/storyNodes.ts";

vi.mock("#svelte/nodes/blockUi/data/chart/Chart.svelte", () => ({ default: vi.fn() }));

const html = (...content: ReadonlyArray<JSONContent>) =>
  render(BlockUiDataStoryHarness, { props: { content } }).body.replace(/<!--[\s\S]*?-->/gu, "");

describe("Steps", () => {
  it("renders an ordered list with spoken states", () => {
    const body = html(
      node("uiSteps", {}, [
        node("uiStep", { label: "Build image", state: "success", description: "1m 12s" }),
        node("uiStep", { label: "Deploy", state: "running" }),
        node("uiStep", { label: "Announce", state: "neutral" }),
      ]),
    );

    expect(body).toMatch(/<ol\b(?:[^>"]|"[^"]*")*\baria-label="Steps"/u);
    expect(body.match(/<li[^>]*data-type="uiStep"/gu)).toHaveLength(3);
    expect(body).toContain(", Succeeded");
    expect(body).toContain(", In progress");
    expect(body).toContain(", Not started");
    expect(body).toContain("1m 12s");
  });

  it("draws every connector from the glyph geometry, never from the text height", () => {
    const body = html(
      node("uiSteps", {}, [
        node("uiStep", { label: "Build image", state: "success", description: "1m 12s" }),
        node("uiStep", { label: "Deploy", state: "queued" }),
      ]),
    );

    expect(body.match(/data-step-connector/gu)).toHaveLength(2);
    expect(body).toContain("--list-glyph: 16px");
    expect(body).toContain("--list-connector-gap: 4px");
    expect(body).toContain("--list-row-gap: 12px");
    expect(body).toContain("group-last/row:hidden");
  });
});
