import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import BlockUiStoryHarness from "#svelte/nodes/blockUi/frame/BlockUiStoryHarness.svelte";
import { block, divider, line, stack } from "#svelte/nodes/blockUi/frame/storyTree.ts";

const htmlOf = (tree: unknown) =>
  render(BlockUiStoryHarness, { props: { tree } }).body.replace(/<!--[^>]*-->/gu, "");

describe("Divider", () => {
  it("renders a themed rule between groups", () => {
    expect(htmlOf(block("Checklist", line("Above"), divider(), line("Below")))).toMatch(
      /Above[\s\S]*<hr data-type="uiDivider" class="[^"]*border-t[^"]*--thread-rule[^"]*"\/?>[\s\S]*Below/u,
    );
  });

  it("never draws a rule at the edge of a container", () => {
    const html = htmlOf(block("Edges", stack(divider(), line("Only child"), divider())));

    expect(html).not.toContain("uiDivider");
    expect(html).toContain("Only child");
  });
});
