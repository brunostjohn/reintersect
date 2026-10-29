import type { AnchorEntry, Projection } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import {
  STORY_BLOCK_ID_ATTR,
  STORY_NODE,
  type StoryNodeJson,
} from "@reintersect/tiptap/isomorphic/story/attrs";
import { Fragment, type Node, type Slice } from "@tiptap/pm/model";
import { ReplaceStep, Transform } from "@tiptap/pm/transform";
import { Array, Either, FastCheck, Option, Order } from "effect";
import { lensScenarioArbitrary, viewEditScriptArbitrary } from "#testing/arbitraries";
import {
  gated,
  paragraph,
  storyDoc,
  testProjectOptions,
  testSignature,
  text,
} from "#testing/index";
import { mapCaret, mapSelection } from "./cursor.ts";
import {
  anchorIdOf,
  docJson,
  hiddenInline,
  normalizedNext,
  projected,
  TEAM,
  viewInput,
} from "./fold.fixtures.ts";
import { checkViewSafe } from "./leak.ts";
import {
  editView,
  foldViews,
  isCleanFold,
  LENS_PROPERTY_OPTIONS,
  normalizedView,
  reparse,
  statusOf,
  visibleCanaries,
  withoutFoldIds,
} from "./lens.fixtures.ts";
import { project } from "./project.ts";

const PUBLIC = testSignature();

const byViewPosDescending = Order.reverse(
  Order.mapInput(Order.number, (anchor: AnchorEntry) => anchor.viewPos),
);

const insideHidden = ({ anchors }: Pick<Projection, "anchors">, pos: number) =>
  Array.some(
    Array.fromIterable(anchors.values()),
    ({ coreFrom, coreTo }) => coreFrom < pos && pos < coreTo,
  );

const parentKey = (doc: Node, pos: number) => {
  const { parent } = doc.resolve(pos);

  return `${parent.type.name}:${parent.attrs[STORY_BLOCK_ID_ATTR] ?? ""}`;
};

const sliceJson = ({ content, openStart, openEnd }: Slice) => ({
  content: Array.map(Fragment.fromArray(content.content).content, docJson),
  openStart,
  openEnd,
});

const isInlineAnchor = (json: StoryNodeJson) => json.type === STORY_NODE.hiddenInline;

const adjacentAnchorBlocks = (json: StoryNodeJson): ReadonlyArray<string> => {
  const content = json.content ?? [];
  const adjacent = Array.some(
    Array.zip(content, Array.drop(content, 1)),
    ([left, right]) => isInlineAnchor(left) && isInlineAnchor(right),
  );

  return [
    ...(adjacent ? [String(json.attrs?.[STORY_BLOCK_ID_ATTR])] : []),
    ...Array.flatMap(content, adjacentAnchorBlocks),
  ];
};

const mergeAnchorRuns = (json: StoryNodeJson, blocks: ReadonlyArray<string>): StoryNodeJson => {
  const content = json.content ?? [];

  if (!blocks.includes(String(json.attrs?.[STORY_BLOCK_ID_ATTR]))) {
    return json.content === undefined
      ? json
      : { ...json, content: Array.map(content, (child) => mergeAnchorRuns(child, blocks)) };
  }

  return {
    ...json,
    content: Array.filterMap(content, (child, index) =>
      isInlineAnchor(child)
        ? Option.liftPredicate(
            { ...child, attrs: { id: "" } },
            () => index === 0 || !isInlineAnchor(content[index - 1]),
          )
        : Option.some(child),
    ),
  };
};

describe("lens projection properties", () => {
  it.prop(
    "projects every signature safely and expands back to the core without leaking a gate",
    [lensScenarioArbitrary],
    ([{ core, gates, signatures }]) => {
      Array.forEach(signatures, (signature) => {
        const options = testProjectOptions(signature);
        const projection = Either.getOrThrowWith(project(core, options), (violation) => violation);
        const expanded = Array.reduce(
          Array.sort(Array.fromIterable(projection.anchors.values()), byViewPosDescending),
          new Transform(projection.doc),
          (transform, { viewPos, coreFrom, coreTo }) =>
            transform.step(new ReplaceStep(viewPos, viewPos + 1, core.slice(coreFrom, coreTo))),
        );
        const positions = Array.range(0, projection.doc.content.size);

        expect(() => projection.doc.check()).not.toThrow();
        expect(Either.isRight(checkViewSafe(projection.doc, options))).toBe(true);
        expect(docJson(expanded.doc)).toEqual(docJson(core));
        expect(
          Array.map(positions, (pos) => [
            projection.expansion.map(pos, -1),
            projection.expansion.map(pos, 1),
          ]),
        ).toEqual(
          Array.map(positions, (pos) => [
            expanded.mapping.map(pos, -1),
            expanded.mapping.map(pos, 1),
          ]),
        );
        expect(visibleCanaries({ doc: projection.doc, signature, gates })).toEqual([]);
      });
    },
    LENS_PROPERTY_OPTIONS,
  );

  it.prop(
    "leaves the core untouched when every view folds unedited, together or alone",
    [lensScenarioArbitrary],
    ([{ core, signatures }]) => {
      const clean = Array.map(signatures, (signature) =>
        viewInput({ core, signature, next: reparse(projected(core, signature).doc) }),
      );
      const together = foldViews({ core, views: clean });
      const results = [together, ...Array.map(clean, (view) => foldViews({ core, views: [view] }))];

      Array.forEach(results, (result) => {
        expect(result.changed).toBe(false);
        expect(result.core).toBe(core);
      });
      expect(Array.fromIterable(together.views.values())).toEqual(
        Array.map(clean, () => ({ _tag: "folded", dropped: 0, exact: true, drops: [] })),
      );
    },
    LENS_PROPERTY_OPTIONS,
  );

  it.prop(
    "re-projects a single view's clean fold as its normalized view",
    [lensScenarioArbitrary, viewEditScriptArbitrary(6), FastCheck.nat()],
    ([{ core, signatures }, edits, choice]) => {
      const signature = signatures[choice % signatures.length];
      const view = editView({ core, signature, signatures, edits, idPrefix: "v" });
      const result = foldViews({ core, views: [view] });
      const status = statusOf(result, signature);

      expect(Option.getOrNull(Option.map(status, ({ _tag }) => _tag))).not.toBe("stale");
      expect(() => result.core.check()).not.toThrow();

      if (Option.exists(status, ({ _tag }) => _tag !== "folded")) {
        expect(result.changed).toBe(false);
      }

      if (isCleanFold(status)) {
        const normalized = docJson(Option.getOrThrow(normalizedView(view)));
        const blocks = adjacentAnchorBlocks(normalized);

        expect(
          mergeAnchorRuns(withoutFoldIds(docJson(projected(result.core, signature).doc)), blocks),
        ).toEqual(mergeAnchorRuns(normalized, blocks));
      }
    },
    LENS_PROPERTY_OPTIONS,
  );

  it("hides two runs behind one anchor once a view deletes the text between them", () => {
    const core = storyDoc(
      "Launch",
      paragraph("p1", text("a"), gated("XX", TEAM), text("b"), gated("XX", TEAM), text("c")),
    );
    const projection = projected(core, PUBLIC);
    const anchors = Array.map(["i:p1:0", "i:p1:1"], (regionKey) =>
      hiddenInline(anchorIdOf(projection, regionKey)),
    );
    const view = viewInput({
      core,
      signature: PUBLIC,
      next: storyDoc("Launch", paragraph("p1", text("a"), ...anchors, text("c"))),
    });
    const result = foldViews({ core, views: [view] });
    const reprojected = projected(result.core, PUBLIC).doc;

    expect(Option.getOrNull(statusOf(result, PUBLIC))).toEqual({
      _tag: "folded",
      dropped: 0,
      exact: true,
      drops: [],
    });
    expect(docJson(normalizedNext(view))).toEqual(
      docJson(storyDoc("Launch", paragraph("p1", text("a"), ...anchors, text("c")))),
    );
    expect(docJson(result.core)).toEqual(
      docJson(storyDoc("Launch", paragraph("p1", text("a"), gated("XXXX", TEAM), text("c")))),
    );
    expect(Array.map(reprojected.child(1).children, (child) => child.type.name)).toEqual([
      "text",
      STORY_NODE.hiddenInline,
      "text",
    ]);
  });

  it.prop(
    "maps carets through the core: identity within a view, the same core position across views",
    [lensScenarioArbitrary],
    ([{ core, signatures }]) => {
      const projections = Array.map(signatures, (signature) => projected(core, signature));
      const corePositions = Array.range(0, core.content.size);

      Array.forEach(projections, (from) => {
        const own = Array.range(0, from.doc.content.size);
        const visible = Array.filter(corePositions, (pos) => !insideHidden(from, pos));

        expect(
          Array.map(own, (pos) => Option.getOrNull(mapCaret({ from, to: from, pos }))),
        ).toEqual(own);

        Array.forEach(projections, (to) => {
          const mapped = Array.map(visible, (pos) =>
            Option.getOrNull(
              Option.map(mapCaret({ from, to, pos: from.collapse.map(pos, -1) }), (target) => [
                to.expansion.map(target, -1),
                parentKey(to.doc, target),
              ]),
            ),
          );

          expect(mapped).toEqual(
            Array.map(visible, (pos) =>
              insideHidden(to, pos) ? null : [pos, parentKey(core, pos)],
            ),
          );
        });
      });
    },
    LENS_PROPERTY_OPTIONS,
  );

  it.prop(
    "maps a selection only onto exactly the core content it covers, up to how text runs are split",
    [
      lensScenarioArbitrary,
      FastCheck.array(FastCheck.tuple(FastCheck.nat(), FastCheck.nat()), {
        minLength: 1,
        maxLength: 6,
      }),
    ],
    ([{ core, signatures }, ends]) => {
      const projections = Array.map(signatures, (signature) => projected(core, signature));
      const pairs = Array.map(
        ends,
        ([anchor, head]) =>
          [anchor % (core.content.size + 1), head % (core.content.size + 1)] as const,
      );

      Array.forEach(Array.cartesian(projections, projections), ([from, to]) => {
        const selections = Array.filter(
          pairs,
          ([anchor, head]) => !(insideHidden(from, anchor) || insideHidden(from, head)),
        );
        const mapped = Array.filterMap(selections, ([anchor, head]) =>
          Option.map(
            mapSelection({
              from,
              to,
              anchor: from.collapse.map(anchor, -1),
              head: from.collapse.map(head, -1),
            }),
            (selection) => ({
              landed: [
                to.expansion.map(selection.anchor, -1),
                to.expansion.map(selection.head, -1),
              ],
              covers: sliceJson(
                to.doc.slice(
                  Math.min(selection.anchor, selection.head),
                  Math.max(selection.anchor, selection.head),
                ),
              ),
              expected: [anchor, head],
              coreSlice: sliceJson(core.slice(Math.min(anchor, head), Math.max(anchor, head))),
            }),
          ),
        );

        expect(Array.map(mapped, ({ landed, covers }) => [landed, covers])).toEqual(
          Array.map(mapped, ({ expected, coreSlice }) => [expected, coreSlice]),
        );
      });
    },
    LENS_PROPERTY_OPTIONS,
  );
});
