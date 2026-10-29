import type { Node } from "@tiptap/pm/model";
import { describe, expect, it } from "@effect/vitest";
import { paragraph, privateSection, text } from "@reintersect/story-doc/testing";
import { Array, Option } from "effect";
import { readCaret, roomPositions, streamEnd, writeCaret } from "./awarenessCursor";
import {
  CORE,
  docOf,
  editDoc,
  P1,
  P3,
  PUBLIC,
  registered,
  SECTION,
  storyOf,
  TEAM,
  TEAM_VIEW,
  viewOf,
} from "./testFixtures";

const STREAMED = docOf(
  P1,
  paragraph("s_st1_0", text("Drafting")),
  paragraph("s_st1_1", text("More")),
  P3,
);

const blockStart = (doc: Node, blockId: string) =>
  Option.getOrThrow(
    Array.findFirst(
      Array.range(0, doc.content.size),
      (pos) => doc.nodeAt(pos)?.attrs.blockId === blockId,
    ),
  );

const elementsOf = (node: Node): ReadonlyArray<Node> =>
  Array.flatMap(node.children, (child) => (child.isText ? [] : [child, ...elementsOf(child)]));

const teamView = () => viewOf(registered(registered(storyOf(CORE), PUBLIC), TEAM_VIEW), TEAM_VIEW);

describe("room positions", () => {
  it("pairs every element of a room that matches its projection", () => {
    const team = teamView();
    const positions = Option.getOrThrow(roomPositions(team.ydoc, team.projection.doc));

    expect(positions.mapping.size).toBe(elementsOf(team.projection.doc).length);
  });

  it("refuses a room whose text no longer lines up with its projection", () => {
    const team = teamView();

    editDoc(team.ydoc, docOf(paragraph("p1", text("Public plan, longer")), SECTION, P3));

    expect(Option.isNone(roomPositions(team.ydoc, team.projection.doc))).toBe(true);
  });

  it("keeps positions for an edit that doesn't move any text", () => {
    const team = teamView();

    editDoc(team.ydoc, docOf(paragraph("p1", text("Public plon")), SECTION, P3));

    expect(Option.isSome(roomPositions(team.ydoc, team.projection.doc))).toBe(true);
  });

  it("round-trips carets in text through relative positions", () => {
    const team = teamView();
    const positions = Option.getOrThrow(roomPositions(team.ydoc, team.projection.doc));
    const p1 = blockStart(team.projection.doc, "p1") + 1;
    const p2 = blockStart(team.projection.doc, "p2") + 1;
    const carets = [
      { anchor: 1, head: 4 },
      { anchor: p1 + 2, head: p1 + 2 },
      { anchor: p2, head: p2 + 6 },
    ];

    expect(
      Array.map(carets, (caret) =>
        Option.flatMap(writeCaret(positions, caret), (json) => readCaret(positions, json)),
      ),
    ).toEqual(Array.map(carets, Option.some));
  });
});

describe("streamEnd", () => {
  it("sits after the text of the stream's last block", () => {
    expect(streamEnd(STREAMED, "st1")).toEqual(
      Option.some(blockStart(STREAMED, "s_st1_1") + 1 + "More".length),
    );
  });

  it("finds a stream block inside a section", () => {
    const nested = docOf(
      P1,
      privateSection({ blockId: "s9", gate: TEAM }, paragraph("s_st2_0", text("Private draft"))),
      P3,
    );

    expect(streamEnd(nested, "st2")).toEqual(
      Option.some(blockStart(nested, "s_st2_0") + 1 + "Private draft".length),
    );
  });

  it("is absent when the doc holds no block of the stream", () => {
    expect(Option.isNone(streamEnd(STREAMED, "st9"))).toBe(true);
  });
});
