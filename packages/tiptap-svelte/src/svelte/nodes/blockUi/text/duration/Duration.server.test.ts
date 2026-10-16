import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import BlockUiStoryHarness from "#svelte/nodes/blockUi/frame/BlockUiStoryHarness.svelte";
import { block, node, text, uiText } from "#svelte/nodes/blockUi/frame/storyTree.ts";

const htmlOf = (attrs: Record<string, unknown>) =>
  render(BlockUiStoryHarness, {
    props: {
      tree: block("Duration", uiText(undefined, text("Took "), node("uiDuration", attrs))),
      hydrationGate: true,
    },
  }).body.replace(/<!--[^>]*-->/gu, "");

describe("Duration", () => {
  it("shows at most two adjacent units with a machine readable value", () => {
    expect(htmlOf({ ms: 3_661_000 })).toMatch(
      /<time data-type="uiDuration" data-block-atom="" datetime="PT1H1M1S" class="[^"]*tabular-nums[^"]*">1h 1m<\/time>/u,
    );
  });

  it("keeps sub-second values instead of rounding them to zero", () => {
    expect(htmlOf({ ms: 450 })).toContain(">450ms</time>");
  });

  it("renders nothing for an invalid duration", () => {
    expect(htmlOf({ ms: -5 })).not.toContain("uiDuration");
  });
});
