import type { Node } from "@tiptap/pm/model";
import { describe, expect, it } from "@effect/vitest";
import { STORY_NODE, type StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Slice } from "@tiptap/pm/model";
import { Array, Either, FastCheck, Option, Order } from "effect";
import { lensScenarioArbitrary, viewEditScriptArbitrary } from "#testing/arbitraries";
import { collectAnchors } from "./anchors.ts";
import { projected, schema } from "./fold.fixtures.ts";
import { editView, LENS_PROPERTY_OPTIONS } from "./lens.fixtures.ts";
import { normalizeView } from "./normalize.ts";

interface Placed {
  readonly node: StoryNodeJson;
  readonly rank: number;
  readonly key: number;
}

const KEY_POOL = 64;

const keysArbitrary = FastCheck.array(FastCheck.nat(), {
  minLength: KEY_POOL,
  maxLength: KEY_POOL,
});

const byKey = Order.mapInput(Order.number, ({ key }: Placed) => key);

const byPlacement = Order.combine(
  Order.mapInput(Order.number, ({ rank }: Placed) => rank),
  byKey,
);

const keyAt = (keys: ReadonlyArray<number>, index: number) => keys[index % keys.length];

const isType = (type: string) => (json: StoryNodeJson) => json.type === type;

const isHiddenInline = isType(STORY_NODE.hiddenInline);

const isHiddenBlock = isType(STORY_NODE.hiddenBlock);

const swappedInline = (json: StoryNodeJson, keys: ReadonlyArray<number>): StoryNodeJson => {
  if (json.content === undefined) return json;

  const content = Array.map(json.content, (child) => swappedInline(child, keys));
  const shuffled = Array.map(
    Array.sort(
      Array.map(Array.filter(content, isHiddenInline), (node, index) => ({
        node,
        rank: 0,
        key: keyAt(keys, index),
      })),
      byKey,
    ),
    ({ node }) => node,
  );
  const [, swapped] = Array.mapAccum(content, 0, (taken, child) =>
    isHiddenInline(child) ? ([taken + 1, shuffled[taken]] as const) : ([taken, child] as const),
  );

  return { ...json, content: swapped };
};

const scatteredBlocks = (content: ReadonlyArray<StoryNodeJson>, keys: ReadonlyArray<number>) => {
  const [title, rest] = Array.splitAt(content, 1);
  const blocks = Array.filter(rest, (child) => !isHiddenBlock(child));
  const anchors = Array.filter(rest, isHiddenBlock);
  const placed = Array.sort(
    [
      ...Array.map(blocks, (node, index) => ({ node, rank: 2 * index + 1, key: 0 })),
      ...Array.map(anchors, (node, index) => ({
        node,
        rank: 2 * (keyAt(keys, index) % (blocks.length + 1)),
        key: keyAt(keys, index + anchors.length),
      })),
    ],
    byPlacement,
  );

  return [...title, ...Array.map(placed, ({ node }) => node)];
};

const reordered = (doc: Node, keys: ReadonlyArray<number>) => {
  const swapped = swappedInline(doc.toJSON(), keys);

  return schema.nodeFromJSON({
    ...swapped,
    content: scatteredBlocks(swapped.content ?? [], keys),
  });
};

const anchorIds = (doc: Node) => Array.map(collectAnchors(doc), ({ id }) => id);

const visibleText = (doc: Node) =>
  Array.reduceRight(collectAnchors(doc), doc, (current, { pos }) =>
    current.replace(pos, pos + 1, Slice.empty),
  ).textContent;

describe("normalizeView properties", () => {
  it.prop(
    "pins hidden blocks a client scattered and inline anchors it swapped back in core order",
    [lensScenarioArbitrary, FastCheck.nat(), keysArbitrary],
    ([{ core, signatures }, pick, keys]) => {
      const projection = projected(core, signatures[pick % signatures.length]);
      const next = reordered(projection.doc, keys);
      const normalized = Either.getOrThrow(
        normalizeView({ base: projection.doc, next, projection, schema }),
      );

      expect(anchorIds(normalized)).toEqual(anchorIds(projection.doc));
      expect(visibleText(normalized)).toBe(visibleText(projection.doc));
    },
    LENS_PROPERTY_OPTIONS,
  );

  it.prop(
    "re-pinning anchors after client edits keeps every visible character the person typed",
    [lensScenarioArbitrary, FastCheck.nat(), viewEditScriptArbitrary(6), keysArbitrary],
    ([{ core, signatures }, pick, edits, keys]) => {
      const signature = signatures[pick % signatures.length];
      const view = editView({
        core,
        signature,
        signatures,
        edits,
        idPrefix: "v",
        clientRules: true,
      });
      const scattered = reordered(view.next, keys);
      const outcome = (next: Node) =>
        Either.getRight(
          normalizeView({ base: view.base, next, projection: view.projection, schema }),
        );

      Option.match(Option.all([outcome(view.next), outcome(scattered)]), {
        onNone: () => undefined,
        onSome: ([edited, repaired]) => {
          expect(anchorIds(repaired)).toEqual(anchorIds(view.base));
          expect(visibleText(repaired)).toBe(visibleText(edited));
        },
      });
    },
    LENS_PROPERTY_OPTIONS,
  );
});
