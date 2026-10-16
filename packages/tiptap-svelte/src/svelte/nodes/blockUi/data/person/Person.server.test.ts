import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import BlockUiStoryHarness from "#svelte/nodes/blockUi/frame/BlockUiStoryHarness.svelte";
import { block, person, uiText } from "#svelte/nodes/blockUi/frame/storyTree.ts";

const htmlOf = (atom: ReturnType<typeof person>) =>
  render(BlockUiStoryHarness, {
    props: { tree: block("People", uiText(undefined, atom)) },
  }).body.replace(/<!--[^>]*-->/gu, "");

describe("Person", () => {
  it("links an external profile in a new tab and says so", () => {
    const body = htmlOf(person("Grace Hopper", { href: "https://github.com/grace" }));

    expect(body).toMatch(
      /<a href="https:\/\/github.com\/grace" target="_blank" rel="noopener noreferrer" dir="auto" class="[^"]*" data-type="uiPerson"/u,
    );
    expect(body).toContain('<span aria-hidden="true">Grace Hopper</span>');
    expect(body).toContain("Grace Hopper (opens in a new tab)");
  });

  it("renders a plain name chip with the avatar inset", () => {
    const body = htmlOf(person("Ada Lovelace"));

    expect(body).toMatch(
      /<span dir="auto" class="[^"]*has-\[>\[data-chip-avatar\]:first-child\]:ps-0\.5[^"]*" data-type="uiPerson"/u,
    );
    expect(body).toContain("data-chip-avatar");
    expect(body).toMatch(/data-block-label="chip"[^>]*>Ada Lovelace<\/span>/u);
    expect(body).not.toContain("opens in a new tab");
  });

  it("gives a linked person a 24px hit area without growing the chip", () => {
    const linked = htmlOf(person("Grace Hopper", { href: "https://github.com/grace" }));
    const plain = htmlOf(person("Ada Lovelace"));
    const classesOf = (html: string) =>
      html.match(/class="([^"]*)" data-type="uiPerson"/u)?.[1]?.split(" ") ?? [];

    expect(classesOf(linked)).toEqual(
      expect.arrayContaining(["relative", "min-h-5", "after:absolute", "after:-inset-y-0.5"]),
    );
    expect(classesOf(linked)).not.toContain("min-h-6");
    expect(classesOf(plain)).not.toContain("after:-inset-y-0.5");
  });
});
