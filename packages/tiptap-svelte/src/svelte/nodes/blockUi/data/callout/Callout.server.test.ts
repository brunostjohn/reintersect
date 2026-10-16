import type { JSONContent } from "@tiptap/core";
import { render } from "svelte/server";
import { describe, expect, it, vi } from "vitest";
import BlockUiDataStoryHarness from "#svelte/nodes/blockUi/data/BlockUiDataStoryHarness.svelte";
import { line, node } from "#svelte/nodes/blockUi/data/storyNodes.ts";

vi.mock("#svelte/nodes/blockUi/data/chart/Chart.svelte", () => ({ default: vi.fn() }));

const html = (...content: ReadonlyArray<JSONContent>) =>
  render(BlockUiDataStoryHarness, { props: { content } }).body.replace(/<!--[\s\S]*?-->/gu, "");

describe("Callout", () => {
  it("renders a toned note with its role glyph, spoken tone, title and body", () => {
    const body = html(
      node("uiCallout", { tone: "warning", title: "Quota almost used" }, [line("87% used")]),
    );

    expect(body).toMatch(/role="note"[^>]*data-type="uiCallout"[^>]*data-tone="warning"/u);
    expect(body).toContain("bg-warning/10");
    expect(body).toContain('data-block-glyph="triangle-alert"');
    expect(body).toContain("text-tone-warning");
    expect(body).toContain(">Warning<");
    expect(body).toContain("Quota almost used");
    expect(body).toContain("87% used");
  });

  it("spaces its text through the shared flow", () => {
    const body = html(node("uiCallout", { tone: "info" }, [line("First"), line("Second")]));

    expect(body.match(/data-space=/gu)).toHaveLength(2);
    expect(body).toContain('data-space="none"');
  });

  it("shows an author icon only on a neutral callout", () => {
    const body = html(node("uiCallout", { icon: "lock" }, [line("Private")]));

    expect(body).toMatch(/data-tone="neutral"/u);
    expect(body).not.toContain("data-block-glyph");
    expect(body).toContain("<svg");
  });

  it("keeps its content when decorative attrs are invalid", () => {
    const body = html(node("uiCallout", { tone: "loud", icon: 42 }, [line("Still here")]));

    expect(body).toMatch(/data-tone="neutral"/u);
    expect(body).toContain("Still here");
  });
});
