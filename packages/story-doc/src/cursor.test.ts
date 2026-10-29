import type { Projection, Signature } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { Array, Option } from "effect";
import { gated, paragraph, privateSection, storyDoc, testSignature, text } from "#testing/index";
import { mapCaret, mapSelection } from "./cursor.ts";
import { blockOf, projected, TEAM } from "./fold.fixtures.ts";

const CORE = storyDoc(
  "Launch",
  paragraph("p1", text("ab"), gated("SECRET", TEAM), text("cd")),
  privateSection({ blockId: "s1", gate: TEAM }, paragraph("p2", text("hidden"))),
  paragraph("p3", text("end")),
);

const SIGNATURES: ReadonlyArray<readonly [string, Signature]> = [
  ["the circle gate", testSignature(TEAM)],
  ["no gates", testSignature()],
];

const TEAM_VIEW = projected(CORE, testSignature(TEAM));

const PUBLIC_VIEW = projected(CORE, testSignature());

const textStart = (view: Projection, blockId: string) => blockOf(view.doc, blockId).pos + 1;

const toPublic = (pos: number) =>
  Option.getOrNull(mapCaret({ from: TEAM_VIEW, to: PUBLIC_VIEW, pos }));

const toTeam = (pos: number) =>
  Option.getOrNull(mapCaret({ from: PUBLIC_VIEW, to: TEAM_VIEW, pos }));

describe("mapCaret", () => {
  it.each(SIGNATURES)(
    "maps every position onto itself between views with %s",
    (_label, signature) => {
      const from = projected(CORE, signature);
      const to = projected(CORE, signature);

      for (const pos of Array.range(0, from.doc.content.size)) {
        expect(Option.getOrNull(mapCaret({ from, to, pos }))).toBe(pos);
      }
    },
  );

  it("maps a caret in text both views see", () => {
    expect(toPublic(textStart(TEAM_VIEW, "p3") + 2)).toBe(textStart(PUBLIC_VIEW, "p3") + 2);
    expect(toTeam(textStart(PUBLIC_VIEW, "p3") + 2)).toBe(textStart(TEAM_VIEW, "p3") + 2);
    expect(toPublic(textStart(TEAM_VIEW, "p1") + 1)).toBe(textStart(PUBLIC_VIEW, "p1") + 1);
  });

  it("maps a caret inside the title normally", () => {
    expect(toPublic(1)).toBe(1);
    expect(toPublic(4)).toBe(4);
    expect(toTeam(4)).toBe(4);
  });

  it("drops a caret inside gated text for the view without the gate", () => {
    const secret = textStart(TEAM_VIEW, "p1") + 2;
    const section = blockOf(TEAM_VIEW.doc, "s1");
    const insideSecret = Array.range(secret + 1, secret + "SECRET".length - 1);
    const insideSection = Array.range(section.pos + 1, section.pos + section.node.nodeSize - 1);

    for (const pos of [...insideSecret, ...insideSection]) {
      expect(toPublic(pos)).toBeNull();
    }
  });

  it("maps the edges of a hidden region onto the edges of its anchor", () => {
    const secret = textStart(TEAM_VIEW, "p1") + 2;
    const anchor = textStart(PUBLIC_VIEW, "p1") + 2;
    const section = blockOf(TEAM_VIEW.doc, "s1");

    expect(toPublic(secret)).toBe(anchor);
    expect(toPublic(secret + "SECRET".length)).toBe(anchor + 1);
    expect(toPublic(section.pos + section.node.nodeSize)).toBe(blockOf(PUBLIC_VIEW.doc, "p3").pos);
    expect(toTeam(anchor)).toBe(secret);
    expect(toTeam(anchor + 1)).toBe(secret + "SECRET".length);
  });

  it("shifts positions after a hidden region by what the target view can't see", () => {
    const afterSecret = textStart(TEAM_VIEW, "p1") + 2 + "SECRET".length;
    const publicAfterSecret = textStart(PUBLIC_VIEW, "p1") + 3;
    const teamP3 = blockOf(TEAM_VIEW.doc, "p3").pos;
    const publicP3 = blockOf(PUBLIC_VIEW.doc, "p3").pos;

    expect(toPublic(afterSecret + 1)).toBe(publicAfterSecret + 1);

    for (const pos of Array.range(teamP3, TEAM_VIEW.doc.content.size)) {
      expect(toPublic(pos)).toBe(pos - teamP3 + publicP3);
      expect(toTeam(pos - teamP3 + publicP3)).toBe(pos);
    }
  });

  it("drops a position outside the source view", () => {
    expect(toPublic(-1)).toBeNull();
    expect(toPublic(TEAM_VIEW.doc.content.size + 1)).toBeNull();
  });
});

describe("mapSelection", () => {
  const select = (anchor: number, head: number) =>
    Option.getOrNull(mapSelection({ from: TEAM_VIEW, to: PUBLIC_VIEW, anchor, head }));

  it("maps a selection both views see", () => {
    expect(select(textStart(TEAM_VIEW, "p3"), textStart(TEAM_VIEW, "p3") + 3)).toEqual({
      anchor: textStart(PUBLIC_VIEW, "p3"),
      head: textStart(PUBLIC_VIEW, "p3") + 3,
    });
  });

  it("drops a selection that reaches into a hidden region from either end", () => {
    const visible = textStart(TEAM_VIEW, "p1");
    const hidden = textStart(TEAM_VIEW, "p1") + 2 + 3;
    const inSection = blockOf(TEAM_VIEW.doc, "s1").pos + 2;
    const end = textStart(TEAM_VIEW, "p3") + 1;

    expect(select(visible, hidden)).toBeNull();
    expect(select(hidden, visible)).toBeNull();
    expect(select(inSection, end)).toBeNull();
    expect(select(end, inSection)).toBeNull();
  });

  it("drops a selection that straddles a hidden region even when both ends are visible", () => {
    const start = textStart(TEAM_VIEW, "p1");
    const end = textStart(TEAM_VIEW, "p3") + 1;
    const beforeSection = blockOf(TEAM_VIEW.doc, "s1").pos - 1;

    expect(select(start, end)).toBeNull();
    expect(select(end, start)).toBeNull();
    expect(select(beforeSection, end)).toBeNull();
  });

  it("maps a selection that ends exactly at the edge of a hidden region", () => {
    const start = textStart(TEAM_VIEW, "p1");
    const secret = start + 2;
    const afterSecret = secret + "SECRET".length;
    const anchor = textStart(PUBLIC_VIEW, "p1") + 2;

    expect(select(start, secret)).toEqual({ anchor: textStart(PUBLIC_VIEW, "p1"), head: anchor });
    expect(select(afterSecret + 1, afterSecret)).toEqual({ anchor: anchor + 2, head: anchor + 1 });
  });
});
