import type { StoryReadBlock } from "@reintersect/story-doc";
import type { StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import { describe, expect, it } from "@effect/vitest";
import { paragraph, storyDocJson, text } from "@reintersect/story-doc/testing";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, DateTime, Option } from "effect";
import { toBlockViews } from "#stories/write/blockList";
import { renderBlocks, renderPassBlocks } from "#stories/write/renderBlocks";
import {
  block,
  CIRCLE_GATE,
  EDITED_AT,
  OTHER_GATE,
  STARTED,
  titleBlock,
} from "#stories/write/testFixtures";
import { STORY_ALREADY_TOLD, StoryPass } from "#stories/write/types";

const LABELS = {
  people: new Map<string, string>(),
  gates: new Map([[CIRCLE_GATE, "Design"]]),
};

const HIDDEN_ID = "hiddenanchor0000000001";

describe("renderBlocks: dates and runs", () => {
  it("shows the date a History entry covers and marks a message run", () => {
    expect(
      renderBlocks(
        [
          block("h1", {
            region: "history",
            sentences: [{ text: "The beta shipped.", cites: ["a1"] }],
            dated: { at: STARTED, until: Option.none() },
          }),
          block("h2", {
            region: "history",
            sentences: [{ text: "Pricing settled.", cites: ["a1"] }],
            dated: {
              at: DateTime.unsafeMake("2026-09-01T00:00:00.000Z"),
              until: Option.some(DateTime.unsafeMake("2026-09-30T00:00:00.000Z")),
            },
          }),
          block("r1", { kind: STORY_NODE.messageRun, sentences: [] }),
        ],
        LABELS,
      ),
    ).toBe(
      [
        "h1 · paragraph · region history · everyone who can open the story · owner writer · not edited by a person · 3 words · dated 1 Sept 2026",
        "  - The beta shipped. [a1]",
        "h2 · paragraph · region history · everyone who can open the story · owner writer · not edited by a person · 2 words · covers 1 Sept 2026 to 30 Sept 2026",
        "  - Pricing settled. [a1]",
        "r1 · messageRun · region body · everyone who can open the story · owner writer · not edited by a person · 0 words",
        "  - people's own messages, quoted word for word",
      ].join("\n"),
    );
  });
});

describe("renderBlocks", () => {
  it("renders a header line per block, then its sentences with their citation keys", () => {
    expect(
      renderBlocks(
        [
          block("p1", {
            region: "now",
            sentences: [
              { text: "The launch moved to Friday.", cites: ["a1", "e2"] },
              { text: "QA is ready.", cites: [] },
            ],
          }),
          block("s1", {
            gate: CIRCLE_GATE,
            kind: STORY_NODE.privateSection,
            owner: "person",
            lastHumanEditAt: Option.some(EDITED_AT),
            sentences: [{ text: "Beta.", cites: ["e4"] }],
          }),
          block("l1", { region: "live", kind: STORY_NODE.live, owner: "person", sentences: [] }),
        ],
        LABELS,
      ),
    ).toBe(
      [
        "p1 · paragraph · region now · everyone who can open the story · owner writer · not edited by a person · 8 words",
        "  - The launch moved to Friday. [a1,e2]",
        "  - QA is ready.",
        "s1 · privateSection · region body · private to Design · owner person · edited by a person at 2026-10-23 10:30 UTC · 1 word",
        "  - Beta. [e4]",
        "l1 · storyLive · region live · everyone who can open the story · owner person · not edited by a person · 0 words",
      ].join("\n"),
    );
  });

  it("falls back to the gate key when the gate has no label", () => {
    expect(renderBlocks([block("s2", { gate: OTHER_GATE, sentences: [] })], LABELS)).toContain(
      `private to ${OTHER_GATE}`,
    );
  });

  it("renders nothing for an empty block list", () => {
    expect(renderBlocks([], LABELS)).toBe("");
  });

  it("never renders hidden content from a projected read", () => {
    const hiddenInline: StoryNodeJson = {
      type: STORY_NODE.hiddenInline,
      attrs: { id: HIDDEN_ID },
      marks: [
        {
          type: "provenance",
          attrs: { sources: [{ kind: "chat_message", ref: "chat_9", quote: "Secret quote" }] },
        },
      ],
    };
    const hiddenBlock: StoryNodeJson = { type: STORY_NODE.hiddenBlock, attrs: { id: HIDDEN_ID } };
    const blocks: ReadonlyArray<StoryReadBlock> = [
      { blockId: "p1", hash: "hash_p1", gate: null, origin: null, region: "body" },
    ];
    const views = toBlockViews({
      read: {
        doc: storyDocJson(
          "Launch",
          paragraph("p1", text("Public plan. "), hiddenInline),
          hiddenBlock,
        ),
        blocks,
        coreSeq: 1,
      },
      evidenceIndex: new Map(),
      covered: () => true,
      audienceGate: null,
      undatedAt: STARTED,
    });
    const rendered = renderBlocks(views.blocks, LABELS);

    expect(Array.map(views.blocks, ({ blockId }) => blockId)).toEqual(["p1"]);
    expect(views.anchors).toEqual([]);
    expect(rendered).toBe(
      [
        "p1 · paragraph · region body · everyone who can open the story · owner person · not edited by a person · 2 words",
        "  - Public plan.",
      ].join("\n"),
    );
    expect(rendered).not.toContain(HIDDEN_ID);
    expect(rendered).not.toContain("Secret");
  });
});

describe("renderPassBlocks", () => {
  const blocks = [
    titleBlock,
    block("n1", { region: "now" }),
    block("n1#g1", { region: "now", gate: OTHER_GATE, kind: "gatedSentence" }),
    block("b1"),
    block("s1", { gate: OTHER_GATE, kind: STORY_NODE.privateSection }),
    block("s2", { gate: CIRCLE_GATE, kind: STORY_NODE.privateSection }),
    block("h1", { region: "history" }),
    block("h2", { region: "history", gate: CIRCLE_GATE }),
    block("l1", { region: "live", kind: STORY_NODE.live, sentences: [] }),
  ];
  const toldIds = (pass: StoryPass) =>
    Array.filterMap(renderPassBlocks({ blocks, labels: LABELS, pass }).split("\n"), (line) =>
      Option.flatMap(
        Option.liftPredicate(line, (each) => each.endsWith(` · ${STORY_ALREADY_TOLD}`)),
        (each) => Array.head(each.split(" · ")),
      ),
    );

  it("marks every block outside a gate pass's own gate as already told", () => {
    expect(toldIds(StoryPass.Gate({ gate: CIRCLE_GATE }))).toStrictEqual([
      "n1",
      "n1#g1",
      "b1",
      "s1",
      "h1",
    ]);
  });

  it("marks nothing on the audience pass, which renders like renderBlocks", () => {
    expect(toldIds(StoryPass.Audience())).toStrictEqual([]);
    expect(renderPassBlocks({ blocks, labels: LABELS, pass: StoryPass.Audience() })).toBe(
      renderBlocks(blocks, LABELS),
    );
  });
});
