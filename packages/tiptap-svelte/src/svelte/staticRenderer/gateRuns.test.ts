// @vitest-environment jsdom

import type { RenderConfig } from "@humanspeak/svelte-render";
import type { JSONContent } from "@tiptap/core";
import { ComponentRenderConfig } from "@humanspeak/svelte-render";
import { textNode } from "@reintersect/tiptap/isomorphic/contentBuilders";
import { describe, expect, it, vi } from "vitest";
import {
  CIRCLE_GATE,
  gateMark,
  hiddenInline,
  PAIR_GATE,
  paragraph,
  provenanceMark,
  storyDocument,
} from "#svelte/editor/editorExtensions/story/storyEditorFixtures.ts";
import { ProvenanceMark } from "#svelte/marks/provenance/index.ts";
import GateMarkNode from "#svelte/nodes/story/gate/GateMark.svelte";
import { getReadOnlyPresetExtensions } from "#svelte/readOnlyPresets/presets.ts";
import { RawHtml } from "./components";
import { renderToSvelteComponent } from "./svelteStaticRenderer";

vi.mock("#svelte/nodes/story/gate/GateMark.svelte", () => ({ default: vi.fn() }));
vi.mock("#svelte/marks/provenance/InteractiveProvenance.svelte", () => ({
  default: () => undefined,
}));

const EXTENSIONS = getReadOnlyPresetExtensions("story", { editable: false });

const gated = (text: string, gate: string, ...marks: NonNullable<JSONContent["marks"]>) =>
  textNode(text, [gateMark(gate), ...marks]);

const configsOf = (config: RenderConfig): ReadonlyArray<RenderConfig> =>
  config instanceof ComponentRenderConfig
    ? [config, ...config.children.flatMap(configsOf)]
    : [config];

const componentsIn = (config: RenderConfig) =>
  configsOf(config).filter((entry) => entry instanceof ComponentRenderConfig);

const gatesIn = (content: JSONContent) =>
  componentsIn(renderToSvelteComponent({ content, extensions: EXTENSIONS })).filter(
    (entry) => entry.component === GateMarkNode,
  );

describe("static gate runs", () => {
  it("wraps a space and a cited sentence under one gate in a single gate", () => {
    const gates = gatesIn(
      storyDocument(
        paragraph(
          textNode("We shipped."),
          gated(" ", CIRCLE_GATE),
          gated("The founder rate holds.", CIRCLE_GATE, provenanceMark()),
        ),
      ),
    );

    expect(gates).toHaveLength(1);
    expect(gates[0]?.props?.gate).toBe(CIRCLE_GATE);
    expect(gates[0]?.children).toMatchObject([
      { component: RawHtml, props: { html: " " } },
      { component: ProvenanceMark },
    ]);
  });

  it("puts the gate outside the citation, as the editor does", () => {
    const citations = gatesIn(
      storyDocument(paragraph(gated("The founder rate holds.", CIRCLE_GATE, provenanceMark()))),
    )
      .flatMap(componentsIn)
      .filter((entry) => entry.component === ProvenanceMark);

    expect(citations).toHaveLength(1);
    expect(citations.flatMap(componentsIn).map((entry) => entry.component)).not.toContain(
      GateMarkNode,
    );
  });

  it("keeps one gate per audience when two gated runs touch", () => {
    const gates = gatesIn(
      storyDocument(
        paragraph(gated("Ada's offer", PAIR_GATE), gated(" and the budget", CIRCLE_GATE)),
      ),
    );

    expect(gates.map((gate) => gate.props?.gate)).toEqual([PAIR_GATE, CIRCLE_GATE]);
  });

  it("ends a run at a hidden anchor", () => {
    const gates = gatesIn(
      storyDocument(
        paragraph(gated("Before", CIRCLE_GATE), hiddenInline(), gated("after", CIRCLE_GATE)),
      ),
    );

    expect(gates).toHaveLength(2);
  });

  it("groups gated text inside headings and list items too", () => {
    const gates = gatesIn(
      storyDocument(
        {
          type: "heading",
          attrs: { level: 2 },
          content: [gated("MCP ", CIRCLE_GATE), gated("support", CIRCLE_GATE, { type: "bold" })],
        },
        {
          type: "bulletList",
          content: [
            {
              type: "listItem",
              content: [
                paragraph(
                  gated(" ", CIRCLE_GATE),
                  gated("Ships Friday.", CIRCLE_GATE, provenanceMark()),
                ),
              ],
            },
          ],
        },
      ),
    );

    expect(gates).toHaveLength(2);
  });

  it("renders text without a gate as before", () => {
    expect(gatesIn(storyDocument(paragraph(textNode("Plain words."))))).toHaveLength(0);
  });
});
