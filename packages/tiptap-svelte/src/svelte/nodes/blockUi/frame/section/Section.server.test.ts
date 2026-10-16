import { readFileSync } from "node:fs";
import { join } from "node:path";
import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import BlockUiStoryHarness from "#svelte/nodes/blockUi/frame/BlockUiStoryHarness.svelte";
import { block, line, node, section, text } from "#svelte/nodes/blockUi/frame/storyTree.ts";

const htmlOf = (tree: unknown) =>
  render(BlockUiStoryHarness, { props: { tree } }).body.replace(/<!--[^>]*-->/gu, "");

const sectionSource = readFileSync(
  join(process.cwd(), "src/svelte/nodes/blockUi/frame/section/Section.svelte"),
  "utf8",
);

describe("Section", () => {
  it("lets a collapsible section shrink to its block instead of its widest child", () => {
    const html = htmlOf(
      block(
        "Wide",
        section(
          { handle: "s:wide", title: "Wide", collapsed: false },
          line("Supercalifragilisticexpialidocious-identifiers-never-break-on-their-own"),
        ),
      ),
    );

    expect(html).toMatch(/<details[^>]*class="block-ui-section group\/section min-w-0/u);
    expect(html).toMatch(
      /<div class="block-ui-section-content[^"]*"><div class="flex min-w-0 flex-col[ "]/u,
    );
    expect(sectionSource).toMatch(
      /::details-content \{[^}]*grid-template-columns: minmax\(0, 1fr\);/u,
    );
    expect(sectionSource).toMatch(/\.block-ui-section-content \{[^}]*min-width: 0;/u);
  });

  it("spaces its children by role, starting flush under the title", () => {
    const html = htmlOf(
      block(
        "Spacing",
        section(
          { title: "Checks" },
          line("All green."),
          node("uiMetaList", undefined, [node("uiMetaItem", undefined, [text("iad1")])]),
          node("uiStack", undefined, [line("Grouped")]),
        ),
      ),
    );
    const body = html.slice(html.indexOf('data-type="uiSection"'));

    expect(body).toMatch(/data-space="none" data-flow-type="uiText"/u);
    expect(body).toMatch(/data-space="tight" data-flow-type="uiMetaList"/u);
    expect(body).toMatch(/data-space="group" data-flow-type="uiStack"/u);
  });

  it("never clamps the title inside a summary but clamps a plain section title", () => {
    const collapsible = htmlOf(
      block(
        "Toggle",
        section({ handle: "s:long", title: "History", collapsed: true }, line("Body")),
      ),
    );
    const plain = htmlOf(block("Plain", section({ title: "History" }, line("Body"))));
    const summary = collapsible.slice(
      collapsible.indexOf("<summary"),
      collapsible.indexOf("</summary>"),
    );

    expect(summary).toContain('data-block-label="title"');
    expect(summary).not.toContain("--block-ui-lines");
    expect(summary).not.toMatch(/\stitle=/u);
    expect(plain).toContain("--block-ui-lines: 2");
  });
});
