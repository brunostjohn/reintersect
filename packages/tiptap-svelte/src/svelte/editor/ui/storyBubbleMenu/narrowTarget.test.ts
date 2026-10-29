// @vitest-environment jsdom

import { personMentionNode, STORY_NODE } from "@reintersect/tiptap/isomorphic";
import { textNode } from "@reintersect/tiptap/isomorphic/contentBuilders";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  CIRCLE_GATE,
  hiddenInline,
  privateSection,
} from "#svelte/editor/editorExtensions/story/storyEditorFixtures.ts";
import { narrowTarget } from "./narrowTarget.ts";
import { block, GATED_BLOCK, PUBLIC_BLOCK, selecting } from "./storyBubbleMenuFixtures.ts";

const FIRST = block("para-1", textNode("First thought on pricing."));
const SECOND = block("para-2", textNode("Second thought on onboarding."));
const REGION = { type: STORY_NODE.region, attrs: { blockId: "region-1", kind: "history" } };
const LIVE = { type: STORY_NODE.live, attrs: { blockId: "live-1", kind: "conversations" } };

describe("narrowTarget", () => {
  it("narrows a fully selected block as a whole block", () => {
    const state = selecting({
      content: [PUBLIC_BLOCK],
      from: "We ship the beta to forty teams on Friday.",
    });

    expect(Option.getOrNull(narrowTarget(state))).toEqual({
      blockIds: ["para-public"],
      ranges: [],
    });
  });

  it("narrows only the selected words of a partly selected block", () => {
    const state = selecting({ content: [PUBLIC_BLOCK], from: "forty teams" });

    expect(Option.getOrNull(narrowTarget(state))).toEqual({
      blockIds: [],
      ranges: [
        {
          blockId: "para-public",
          anchor: {
            exact: "forty teams",
            prefix: "We ship the beta to ",
            suffix: " on Friday.",
            start: 20,
          },
        },
      ],
    });
  });

  it("clips the range's context to the public text beside gated words", () => {
    const state = selecting({ content: [GATED_BLOCK], from: "ship on" });

    expect(Option.getOrNull(narrowTarget(state))).toEqual({
      blockIds: [],
      ranges: [
        {
          blockId: "para-gated",
          anchor: { exact: "ship on", prefix: "We ", suffix: " Friday. ", start: 3 },
        },
      ],
    });
  });

  it("keeps fully selected blocks whole and gives each partly selected block one range", () => {
    const state = selecting({
      content: [FIRST, REGION, SECOND],
      from: "pricing.",
      to: "Second thought on onboarding.",
    });
    const target = Option.getOrThrow(narrowTarget(state));

    expect(target.blockIds).toEqual(["para-2"]);
    expect(target.ranges).toHaveLength(1);
    expect(target.ranges[0]?.blockId).toBe("para-1");
    expect(target.ranges[0]?.anchor.exact).toBe("pricing.");
  });

  it("narrows several whole blocks and skips region markers", () => {
    const state = selecting({
      content: [FIRST, REGION, SECOND],
      from: "First thought on pricing.",
      to: "Second thought on onboarding.",
    });

    expect(Option.getOrNull(narrowTarget(state))).toEqual({
      blockIds: ["para-1", "para-2"],
      ranges: [],
    });
  });

  it.each([
    ["gated text", [GATED_BLOCK], "Friday.", "Pricing"],
    ["a private section", [privateSection(CIRCLE_GATE, FIRST)], "thought", "thought"],
    ["a live block", [FIRST, LIVE, SECOND], "pricing.", "Second"],
    [
      "a hidden anchor",
      [block("para-1", textNode("Before "), hiddenInline(), textNode(" after"))],
      "Before",
      "after",
    ],
  ] as const)("never narrows a selection holding %s", (_label, content, from, to) => {
    expect(Option.isNone(narrowTarget(selecting({ content, from, to })))).toBe(true);
  });

  it("anchors the range in the projected text the server resolves, mentions and breaks included", () => {
    const content = [
      block(
        "para-mention",
        textNode("Ask "),
        personMentionNode("member-grace", "Grace"),
        textNode(" about"),
        { type: "hardBreak" },
        textNode("pricing today"),
      ),
    ];

    expect(Option.getOrThrow(narrowTarget(selecting({ content, from: "pricing" }))).ranges).toEqual(
      [
        {
          blockId: "para-mention",
          anchor: { exact: "pricing", prefix: "Ask @Grace about\n", suffix: " today", start: 17 },
        },
      ],
    );
    expect(
      Option.getOrThrow(narrowTarget(selecting({ content, from: "Ask", to: "about" }))).ranges,
    ).toEqual([
      {
        blockId: "para-mention",
        anchor: { exact: "Ask @Grace about", prefix: "", suffix: "\npricing today", start: 0 },
      },
    ]);
  });

  it("narrows words beside a hidden anchor without crossing it", () => {
    const state = selecting({
      content: [block("para-1", textNode("Before "), hiddenInline(), textNode(" after"))],
      from: "Before",
    });

    expect(Option.getOrThrow(narrowTarget(state)).ranges).toEqual([
      { blockId: "para-1", anchor: { exact: "Before", prefix: "", suffix: " ", start: 0 } },
    ]);
  });
});
