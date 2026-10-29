import type { StorySegmentGates } from "@reintersect/story-doc";
import type { StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import { describe, expect, it } from "@effect/vitest";
import { circleStoryGate } from "@reintersect/effect/schema";
import { gated, paragraph, text } from "@reintersect/story-doc/testing";
import { createTextAnchor, projectAnchorText } from "@reintersect/tiptap/isomorphic";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Option } from "effect";
import { rebuildSegments } from "#stories/write/markedSegments";
import { markerLabels, withoutMarkers } from "#stories/write/markedText";
import { locatePassage } from "./steerText.ts";

const TEAM = circleStoryGate("team_steer");

const OTHER = circleStoryGate("team_other");

const AUDIENCE: StorySegmentGates = { passGate: null, sectionGate: null };

const HIDDEN = { type: STORY_NODE.hiddenInline, attrs: { id: "abcdefghijklmnopqrstuv" } };

const plainText = (block: StoryNodeJson) =>
  (block.content ?? [])
    .map((node) => projectAnchorText({ type: node.type, attrs: node.attrs, text: node.text }))
    .join("");

const anchorOf = (block: StoryNodeJson, exact: string) => {
  const blockText = `${plainText(block)}\n`;
  const start = blockText.indexOf(exact);

  return createTextAnchor({ text: blockText, start, end: start + exact.length });
};

const passageOf = (block: StoryNodeJson, exact: string, gates = AUDIENCE) =>
  locatePassage({ block, anchor: anchorOf(block, exact), gates });

const BLOCK = paragraph(
  "p1",
  text("First sentence here. The team will "),
  text("review", { type: "bold" }),
  text(" the plan soon. Last one."),
);

describe("locatePassage", () => {
  it("widens a selection to the whole sentences it touches", () => {
    const passage = Option.getOrThrow(passageOf(BLOCK, "review the"));

    expect(passage.text).toBe("The team will review the plan soon.");
    expect(passage.ownText).toBe("The team will review the plan soon.");
    expect(passage.sentences).toStrictEqual([
      { text: "The team will review the plan soon.", sources: [] },
    ]);
    expect(passage.markers).toStrictEqual([]);
  });

  it("covers every sentence a selection spans", () => {
    const passage = Option.getOrThrow(passageOf(BLOCK, "here. The team"));

    expect(passage.text).toBe("First sentence here. The team will review the plan soon.");
    expect(passage.sentences).toHaveLength(2);
  });

  it("finds nothing when the passage is gone", () => {
    const anchor = anchorOf(BLOCK, "review the");
    const edited = paragraph("p1", text("Something else entirely."));

    expect(Option.isNone(locatePassage({ block: edited, anchor, gates: AUDIENCE }))).toBe(true);
  });

  it("marks private text hidden inside the passage", () => {
    const block = paragraph(
      "p2",
      text("We ship Friday"),
      HIDDEN,
      text(" to the client. Next one."),
    );
    const passage = Option.getOrThrow(passageOf(block, "ship Friday"));

    expect(passage.text).toBe("We ship Friday⟪1⟫ to the client.");
    expect(passage.ownText).toBe("We ship Friday to the client.");
    expect(passage.markers).toStrictEqual([{ label: 1, group: 0, text: "", hidden: true }]);
  });

  it("marks visible text another gate owns and says what it reads", () => {
    const block = paragraph("p3", text("We ship "), gated("Friday", TEAM), text(" to Acme."));
    const passage = Option.getOrThrow(passageOf(block, "to Acme"));

    expect(passage.text).toBe("We ship ⟪1⟫ to Acme.");
    expect(passage.markers).toStrictEqual([{ label: 1, group: 0, text: "Friday", hidden: false }]);
  });

  it("leaves fixed runs before the passage out of it", () => {
    const block = paragraph(
      "p4",
      text("Shared part. "),
      HIDDEN,
      gated("Their secret. ", TEAM),
      text("Last part."),
    );
    const passage = Option.getOrThrow(passageOf(block, "Last part"));

    expect(passage.text).toBe("Last part.");
    expect(passage.markers).toStrictEqual([]);
  });

  it("widens the passage over a fixed run that a sentence starts inside", () => {
    const block = paragraph("p5", text("Hello "), gated("there. Bob", TEAM), text(" said hi."));
    const passage = Option.getOrThrow(passageOf(block, "said hi"));

    expect(passage.text).toBe("⟪1⟫ said hi.");
    expect(passage.span).toStrictEqual({ start: 6, end: 25 });
    expect(passage.markers).toStrictEqual([
      { label: 1, group: 0, text: "there. Bob", hidden: false },
    ]);
  });

  it("lets a gated pass own its gate's runs while the shared text stays fixed", () => {
    const block = paragraph("p6", text("Shared part. "), gated("Private part here.", TEAM));
    const gates = { passGate: TEAM, sectionGate: null };
    const passage = Option.getOrThrow(passageOf(block, "Private part", gates));

    expect(passage.text).toBe("Private part here.");
    expect(passage.markers).toStrictEqual([]);
    expect(Option.isNone(passageOf(block, "Shared", gates))).toBe(true);
  });
});

describe("markers", () => {
  it("reads marker labels in order and strips them from text", () => {
    expect(markerLabels("A⟪2⟫ b ⟪1⟫ c ⟪10⟫")).toStrictEqual([2, 1, 10]);
    expect(withoutMarkers("We ship Friday⟪1⟫ to Acme.")).toBe("We ship Friday to Acme.");
  });
});

interface RebuildOptions {
  readonly block: StoryNodeJson;
  readonly exact: string;
  readonly runs: ReadonlyArray<StoryNodeJson>;
  readonly gates?: StorySegmentGates;
}

describe("rebuilding a located passage", () => {
  const rebuild = ({ block, exact, runs, gates = AUDIENCE }: RebuildOptions) =>
    Option.map(
      Option.flatMap(passageOf(block, exact, gates), (marked) => rebuildSegments({ marked, runs })),
      (segments) => segments.map((segment) => segment.map((node) => node.text)),
    );

  it("puts the rewrite around the hidden run the model kept in place", () => {
    const block = paragraph(
      "p1",
      text("We ship Friday"),
      HIDDEN,
      text(" to the client. Next one."),
    );

    expect(
      rebuild({
        block,
        exact: "ship Friday",
        runs: [text("We plan to ship Friday⟪1⟫ for the client.")],
      }),
    ).toStrictEqual(Option.some([["We plan to ship Friday"], [" for the client.", " Next one."]]));
  });

  it("keeps fixed runs before the passage where they were", () => {
    const block = paragraph(
      "p2",
      text("Shared part. "),
      gated("Their secret. ", TEAM),
      text("Last part."),
    );

    expect(rebuild({ block, exact: "Last part", runs: [text("The final part.")] })).toStrictEqual(
      Option.some([["Shared part. "], ["The final part."]]),
    );
  });

  it("keeps two markers written side by side as two fixed runs", () => {
    const block = paragraph(
      "p3",
      text("A "),
      gated("x", TEAM),
      text(" b "),
      gated("y", OTHER),
      text(" c."),
    );

    expect(rebuild({ block, exact: "b", runs: [text("A ⟪1⟫⟪2⟫ c.")] })).toStrictEqual(
      Option.some([["A "], [], [" c."]]),
    );
  });

  it("writes a gated pass's rewrite after the shared text it can't change", () => {
    const block = paragraph("p4", text("Shared part. "), gated("Private part here.", TEAM));

    expect(
      rebuild({
        block,
        exact: "Private part",
        runs: [gated("Private part, reworded.", TEAM)],
        gates: { passGate: TEAM, sectionGate: null },
      }),
    ).toStrictEqual(Option.some([[], ["Private part, reworded."]]));
  });

  it("returns nothing when the model drops or invents a marker", () => {
    const block = paragraph("p5", text("We ship "), HIDDEN, text("Friday."));

    expect(
      Option.isNone(rebuild({ block, exact: "ship", runs: [text("We ship on Friday.")] })),
    ).toBe(true);
    expect(
      Option.isNone(rebuild({ block, exact: "ship", runs: [text("We ship ⟪2⟫ Friday.")] })),
    ).toBe(true);
  });
});
