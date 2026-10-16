import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import BlockUiStoryHarness from "#svelte/nodes/blockUi/frame/BlockUiStoryHarness.svelte";
import { block, status, uiText } from "#svelte/nodes/blockUi/frame/storyTree.ts";

const htmlOf = (...atoms: ReadonlyArray<ReturnType<typeof status>>) =>
  render(BlockUiStoryHarness, {
    props: { tree: block("Status", uiText(undefined, ...atoms)) },
  }).body.replace(/<!--[^>]*-->/gu, "");

describe("Status", () => {
  it("shows the label beside a toned state glyph and always speaks the state", () => {
    const body = htmlOf(status("failure", "Build failed"));

    expect(body).toMatch(/data-type="uiStatus" data-tone="danger"/u);
    expect(body).toContain('data-block-glyph="circle-x"');
    expect(body).toContain("text-tone-danger");
    expect(body).toContain(
      '<span aria-hidden="true">Build failed</span><span class="sr-only">Build failed, Failed</span>',
    );
  });

  it("defaults the visible text to the state word", () => {
    const body = htmlOf(status("success"));

    expect(body).toMatch(/data-block-label="chip"[^>]*>Succeeded<\/span>/u);
    expect(body).not.toContain("sr-only");
  });

  it("spins an HTML wrapper around the running glyph, never the svg, only when motion is allowed", () => {
    const running = htmlOf(status("running", "Deploying"));

    expect(running).toMatch(/<span class="block-ui-spinner [^"]*motion-safe:animate-spin/u);
    expect(running).not.toMatch(/<svg[^>]*animate-spin/u);
    expect(htmlOf(status("queued", "Waiting"))).not.toContain("animate-spin");
  });

  it("renders nothing for an unknown state", () => {
    expect(htmlOf(status("exploded", "Boom"))).not.toContain('data-type="uiStatus"');
  });
});
