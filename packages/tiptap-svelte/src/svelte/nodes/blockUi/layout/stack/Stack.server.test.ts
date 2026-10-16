import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import BlockUiStoryHarness from "#svelte/nodes/blockUi/frame/BlockUiStoryHarness.svelte";
import { block, line, node, stack } from "#svelte/nodes/blockUi/frame/storyTree.ts";

const htmlOf = (tree: unknown) =>
  render(BlockUiStoryHarness, { props: { tree } }).body.replace(/<!--[^>]*-->/gu, "");

describe("Stack", () => {
  it("spaces its children by role and ignores the removed gap knob", () => {
    const html = htmlOf(block("Stack", node("uiStack", { gap: "lg" }, [line("One"), line("Two")])));
    const inner = html.slice(html.indexOf('data-type="uiStack"'));

    expect(html).toMatch(/data-type="uiStack" class="flex min-w-0 flex-col"/u);
    expect(inner).toMatch(/data-space="none" data-flow-type="uiText"/u);
    expect(inner).toMatch(/data-space="flow" data-flow-type="uiText"/u);
    expect(html).not.toContain("gap-5");
  });

  it("is spaced from its siblings as a group", () => {
    const html = htmlOf(block("Stack", line("Before"), stack(line("Inside")), line("After")));

    expect(html).toMatch(/data-space="group" data-flow-type="uiStack"/u);
    expect(html).toMatch(/Inside[\s\S]*data-space="group" data-flow-type="uiText"/u);
  });
});
