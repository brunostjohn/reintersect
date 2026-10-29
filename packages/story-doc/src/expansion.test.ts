import type { Node } from "@tiptap/pm/model";
import type { AnchorEntry, Projection, Signature } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { circleStoryGate, pairStoryGate } from "@reintersect/effect/schema";
import { Transform } from "@tiptap/pm/transform";
import { Array, Either, Order, pipe } from "effect";
import {
  bulletList,
  gated,
  listItem,
  paragraph,
  privateSection,
  storyDoc,
  testProjectOptions,
  testSignature,
  text,
} from "#testing/index";
import { collapseMap, expansionMap } from "./expansion.ts";
import { project } from "./project.ts";

const TEAM = circleStoryGate("team1");
const PAIR = pairStoryGate("alice", "bob");

const CORE = storyDoc(
  "Launch",
  paragraph("p1", text("ab"), gated("SECRET", TEAM), text("cd"), gated("X", TEAM)),
  privateSection({ blockId: "s1", gate: TEAM }, paragraph("p2", text("hidden one"))),
  privateSection({ blockId: "s2", gate: PAIR }, paragraph("p3", text("hidden two"))),
  bulletList("l1", listItem("li1", paragraph("p4", text("x"), gated("Y", PAIR), text("z")))),
  paragraph("p5", text("end")),
);

const SIGNATURES: ReadonlyArray<readonly [string, Signature]> = [
  ["no gates", testSignature()],
  ["the circle gate", testSignature(TEAM)],
  ["the pair gate", testSignature(PAIR)],
];

const projected = (signature: Signature) =>
  Either.getOrThrow(project(CORE, testProjectOptions(signature)));

const anchorsOf = (projection: Projection) => Array.fromIterable(projection.anchors.values());

const positions = (doc: Node) => Array.range(0, doc.content.size);

const strictlyInside = (pos: number, anchors: ReadonlyArray<AnchorEntry>) =>
  Array.some(anchors, (anchor) => pos > anchor.coreFrom && pos < anchor.coreTo);

const expandWithSteps = (projection: Projection) =>
  pipe(
    anchorsOf(projection),
    Array.sort(
      Order.reverse(Order.mapInput(Order.number, (anchor: AnchorEntry) => anchor.viewPos)),
    ),
    Array.reduce(new Transform(projection.doc), (tr, anchor) =>
      tr.replaceWith(
        anchor.viewPos,
        anchor.viewPos + 1,
        CORE.slice(anchor.coreFrom, anchor.coreTo).content,
      ),
    ),
  );

describe("expansion", () => {
  it.each(SIGNATURES)(
    "matches the mapping of replacing every anchor for %s",
    (_label, signature) => {
      const view = projected(signature);
      const tr = expandWithSteps(view);

      expect(view.anchors.size).toBeGreaterThan(0);
      expect(tr.doc.eq(CORE)).toBe(true);

      for (const pos of positions(view.doc)) {
        expect([view.expansion.map(pos, -1), view.expansion.map(pos, 1)]).toEqual([
          tr.mapping.map(pos, -1),
          tr.mapping.map(pos, 1),
        ]);
      }
    },
  );

  it("maps both sides of every anchor to the edges of its hidden range", () => {
    const view = projected(testSignature());

    for (const anchor of anchorsOf(view)) {
      expect([
        view.expansion.map(anchor.viewPos, -1),
        view.expansion.map(anchor.viewPos, 1),
      ]).toEqual([anchor.coreFrom, anchor.coreFrom]);
      expect([
        view.expansion.map(anchor.viewPos + 1, -1),
        view.expansion.map(anchor.viewPos + 1, 1),
      ]).toEqual([anchor.coreTo, anchor.coreTo]);
    }
  });

  it("maps the text on either side of an inline anchor exactly", () => {
    const view = projected(testSignature());
    const [secret] = anchorsOf(view);

    expect(view.doc.textBetween(secret.viewPos - 2, secret.viewPos)).toBe("ab");
    expect(CORE.textBetween(secret.coreFrom - 2, secret.coreFrom)).toBe("ab");
    expect(view.doc.textBetween(secret.viewPos + 1, secret.viewPos + 3)).toBe("cd");
    expect(CORE.textBetween(secret.coreTo, secret.coreTo + 2)).toBe("cd");
    expect(CORE.textBetween(secret.coreFrom, secret.coreTo)).toBe("SECRET");
  });

  it("keeps adjacent hidden sections back to back", () => {
    const view = projected(testSignature());
    const blocks = Array.filter(anchorsOf(view), (anchor) => anchor.kind === "block");

    expect(Array.map(blocks, (anchor) => anchor.regionKey)).toEqual(["b:s1", "b:s2"]);
    expect(blocks[1].viewPos).toBe(blocks[0].viewPos + 1);
    expect(blocks[1].coreFrom).toBe(blocks[0].coreTo);
    expect(view.expansion.map(blocks[1].viewPos)).toBe(blocks[0].coreTo);
  });

  it.each(SIGNATURES)("round-trips view positions through collapse for %s", (_label, signature) => {
    const view = projected(signature);

    for (const pos of positions(view.doc)) {
      expect(view.collapse.map(view.expansion.map(pos, -1), -1)).toBe(pos);
      expect(view.collapse.map(view.expansion.map(pos, 1), 1)).toBe(pos);
    }
  });

  it.each(SIGNATURES)(
    "round-trips core positions outside hidden ranges for %s",
    (_label, signature) => {
      const view = projected(signature);
      const anchors = anchorsOf(view);

      for (const pos of Array.filter(positions(CORE), (core) => !strictlyInside(core, anchors))) {
        expect(view.expansion.map(view.collapse.map(pos))).toBe(pos);
      }
    },
  );

  it("collapses a position inside a hidden range onto its anchor", () => {
    const view = projected(testSignature());

    const inside = Array.flatMap(anchorsOf(view), (anchor) =>
      Array.map(
        Array.filter(positions(CORE), (pos) => pos > anchor.coreFrom && pos < anchor.coreTo),
        (pos) => ({ anchor, pos }),
      ),
    );

    expect(inside.length).toBeGreaterThan(0);

    for (const { anchor, pos } of inside) {
      expect(view.collapse.map(pos, -1)).toBe(anchor.viewPos);
      expect(view.collapse.map(pos, 1)).toBe(anchor.viewPos + 1);
    }
  });

  it("rebuilds the projection maps from its anchors", () => {
    const view = projected(testSignature());
    const expansion = expansionMap(view);
    const collapse = collapseMap(view);

    for (const pos of positions(view.doc)) {
      expect([expansion.map(pos, -1), expansion.map(pos, 1)]).toEqual([
        view.expansion.map(pos, -1),
        view.expansion.map(pos, 1),
      ]);
    }

    for (const pos of positions(CORE)) {
      expect([collapse.map(pos, -1), collapse.map(pos, 1)]).toEqual([
        view.collapse.map(pos, -1),
        view.collapse.map(pos, 1),
      ]);
    }
  });
});
