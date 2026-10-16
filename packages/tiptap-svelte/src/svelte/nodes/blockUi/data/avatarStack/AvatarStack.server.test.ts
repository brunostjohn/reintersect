import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import BlockUiStoryHarness from "#svelte/nodes/blockUi/frame/BlockUiStoryHarness.svelte";
import { block, node } from "#svelte/nodes/blockUi/frame/storyTree.ts";

const htmlOf = (attrs: Record<string, unknown>) =>
  render(BlockUiStoryHarness, {
    props: { tree: block("Attendees", node("uiAvatarStack", attrs)) },
  }).body.replace(/<!--[^>]*-->/gu, "");

const people = (count: number) =>
  Array.from({ length: count }, (_, index) => ({ name: `Person ${index + 1}` }));

describe("AvatarStack", () => {
  it("shows five faces and a +N button that opens everyone", () => {
    const body = htmlOf({ label: "Attendees", people: people(50) });

    expect(body.match(/title="Person \d+"/gu)).toHaveLength(5);
    expect(body).toMatch(/<button[^>]*aria-label="Show 45 more people"[^>]*>\+45<\/button>/u);
    expect(body).toMatch(/aria-labelledby="[^"]+-label"/u);
    expect(body).toMatch(/data-block-label="meta"[^>]*>Attendees<\/span>/u);
  });

  it("keeps the +N button out of the avatar overlap", () => {
    const body = htmlOf({ people: people(9) });
    const list = body.slice(body.indexOf("-space-x-1.5"), body.indexOf("</ul>"));

    expect(list).not.toContain("data-avatar-stack-more");
    expect(body).toContain("data-avatar-stack-more");
  });

  it("shows six people without an overflow button", () => {
    const body = htmlOf({ people: people(6) });

    expect(body.match(/title="Person \d+"/gu)).toHaveLength(6);
    expect(body).not.toContain("data-avatar-stack-more");
    expect(body).toContain('aria-label="People"');
  });
});
