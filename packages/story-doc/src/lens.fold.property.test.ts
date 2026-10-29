import type { Node } from "@tiptap/pm/model";
import type { ViewEdit } from "#testing/arbitraries";
import { describe, expect, it } from "@effect/vitest";
import { Transform } from "@tiptap/pm/transform";
import { Array, FastCheck, HashSet, Option } from "effect";
import { LENS_GATES, lensScenarioArbitrary, viewEditScriptsArbitrary } from "#testing/arbitraries";
import { paragraph, privateSection, storyDoc, testSignature, text } from "#testing/index";
import {
  anchorIdOf,
  blockIds,
  blockOf,
  docJson,
  hiddenBlock,
  projected,
  schema,
  viewInput,
} from "./fold.fixtures.ts";
import {
  blockIdProblems,
  editView,
  foldViews,
  hiddenContent,
  LENS_PROPERTY_OPTIONS,
  leakedCanaries,
  normalizedView,
  reparse,
  statusOf,
  touchedBlocks,
  widenedBlocks,
} from "./lens.fixtures.ts";
import { touchedAnchors } from "./recreate.arbitraries.ts";
import { recreateSteps } from "./recreate.ts";

const VIEW_CANARIES = ["Q0Q", "Q1Q", "Q2Q", "Q3Q"];

const [TEAM_GATE] = LENS_GATES;

const PUBLIC_SIGNATURE = testSignature();

const TEAM_SIGNATURE = testSignature(TEAM_GATE.gate);

const CLEAN_FOLD = { _tag: "folded", dropped: 0, exact: true, drops: [] };

const SECTION = privateSection(
  { blockId: "s1", gate: TEAM_GATE.gate },
  paragraph("p1", text("XX")),
);

const SECTION_CORE = storyDoc("Launch", paragraph("p0", text("ab")), SECTION);

const P1 = paragraph("p1", text("One"));

const P2 = paragraph("p2", text("Two"));

const P3 = paragraph("p3", text("Three"));

const P4 = paragraph("p4", text("Four"));

const canaryTargetsArbitrary = FastCheck.array(FastCheck.tuple(FastCheck.nat(), FastCheck.nat()), {
  minLength: 4,
  maxLength: 4,
});

const roundsArbitrary = FastCheck.array(viewEditScriptsArbitrary(4), {
  minLength: 1,
  maxLength: 3,
});

const canaryEdit = (index: number, [target, offset]: readonly [number, number]) =>
  ({
    _tag: "InsertText",
    target,
    offset,
    value: VIEW_CANARIES[index],
    marks: [],
  }) satisfies ViewEdit;

const sectionFold = (next: Node) =>
  foldViews({
    core: SECTION_CORE,
    views: [viewInput({ core: SECTION_CORE, signature: TEAM_SIGNATURE, next })],
  });

describe("lens fold properties", () => {
  it.prop(
    "never changes content hidden from the view that folded, and never recreates a step over an anchor",
    [lensScenarioArbitrary, viewEditScriptsArbitrary(6)],
    ([{ core, signatures }, scripts]) => {
      Array.forEach(signatures, (signature, index) => {
        const view = editView({
          core,
          signature,
          signatures,
          edits: scripts[index],
          idPrefix: `v${index}`,
        });
        const result = foldViews({ core, views: [view] });
        const touched = Option.map(normalizedView(view), (next) =>
          touchedAnchors(view.base, recreateSteps(view.base, next, { schema }).transform),
        );

        expect(hiddenContent(result.core, signature)).toEqual(hiddenContent(core, signature));
        expect(Option.getOrElse(touched, () => [])).toEqual([]);
      });
    },
    LENS_PROPERTY_OPTIONS,
  );

  it.prop(
    "converges: once every dirty view folded, a quiet pass changes nothing",
    [lensScenarioArbitrary, roundsArbitrary],
    ([{ core, signatures }, rounds]) => {
      const newBlockId = blockIds();
      const settled = Array.reduce(rounds, core, (current, scripts, round) => {
        const views = Array.map(signatures, (signature, index) =>
          editView({
            core: current,
            signature,
            signatures,
            edits: scripts[index],
            idPrefix: `r${round}v${index}`,
          }),
        );
        const result = foldViews({ core: current, views, newBlockId });

        expect(() => result.core.check()).not.toThrow();
        expect(blockIdProblems(result.core)).toEqual([]);

        return result.core;
      });
      const quiet = foldViews({
        core: settled,
        views: Array.map(signatures, (signature) =>
          viewInput({ core: settled, signature, next: reparse(projected(settled, signature).doc) }),
        ),
        newBlockId,
      });

      expect(quiet.changed).toBe(false);
      expect(quiet.core).toBe(settled);
      expect(Array.fromIterable(quiet.views.values())).toEqual(
        Array.map(signatures, () => CLEAN_FOLD),
      );
    },
    LENS_PROPERTY_OPTIONS,
  );

  it.prop(
    "keeps every dirty view's canary in one pass unless another view changed a block it changed",
    [lensScenarioArbitrary, viewEditScriptsArbitrary(3), canaryTargetsArbitrary],
    ([{ core, signatures }, scripts, targets]) => {
      const views = Array.map(signatures, (signature, index) =>
        editView({
          core,
          signature,
          signatures,
          edits: [...scripts[index], canaryEdit(index, targets[index])],
          idPrefix: `v${index}`,
        }),
      );
      const together = foldViews({ core, views });
      const touched = Array.map(views, touchedBlocks);
      const owed = Array.filterMap(views, (view, index) =>
        Option.liftPredicate(VIEW_CANARIES[index], (canary) => {
          const keptAlone = foldViews({ core, views: [view] }).core.textContent.includes(canary);
          const overlapped = Array.some(
            touched,
            (other, otherIndex) =>
              otherIndex !== index && HashSet.size(HashSet.intersection(other, touched[index])) > 0,
          );

          return keptAlone && !overlapped;
        }),
      );

      expect(() => together.core.check()).not.toThrow();
      expect(Array.filter(owed, (canary) => !together.core.textContent.includes(canary))).toEqual(
        [],
      );
    },
    LENS_PROPERTY_OPTIONS,
  );

  it.prop(
    "never widens a block's gate or exposes gated text when views keep section content inside its privateSection and never strip a gate mark, as the client enforces",
    [lensScenarioArbitrary, viewEditScriptsArbitrary(6)],
    ([{ core, gates, signatures }, scripts]) => {
      const views = Array.map(signatures, (signature, index) =>
        editView({
          core,
          signature,
          signatures,
          edits: scripts[index],
          idPrefix: `v${index}`,
          clientRules: true,
        }),
      );
      const results = [
        foldViews({ core, views }),
        ...Array.map(views, (view) => foldViews({ core, views: [view] })),
      ];

      Array.forEach(results, (result) => {
        expect(widenedBlocks(core, result.core)).toEqual([]);
        expect(leakedCanaries(result.core, gates)).toEqual([]);
      });
    },
    LENS_PROPERTY_OPTIONS,
  );

  it("folds section text a view joins or drags out of its privateSection as a plain insertion, so keeping it inside is the client's job", () => {
    const base = projected(SECTION_CORE, TEAM_SIGNATURE).doc;
    const joinedNext = new Transform(base).delete(
      blockOf(base, "p0").pos + 2,
      blockOf(base, "p1").pos + 2,
    ).doc;
    const draggedCore = storyDoc(
      "Launch",
      paragraph("p0", text("ab")),
      paragraph("v1", text("X")),
      privateSection({ blockId: "s1", gate: TEAM_GATE.gate }, paragraph("p1", text("X"))),
    );
    const results = [sectionFold(joinedNext), sectionFold(draggedCore)];

    expect(docJson(joinedNext)).toEqual(docJson(storyDoc("Launch", paragraph("p0", text("aX")))));
    expect(
      Array.map(results, (result) => Option.getOrNull(statusOf(result, TEAM_SIGNATURE))),
    ).toEqual([CLEAN_FOLD, CLEAN_FOLD]);
    expect(Array.map(results, (result) => docJson(result.core))).toEqual([
      docJson(storyDoc("Launch", paragraph("p0", text("aX")))),
      docJson(draggedCore),
    ]);
    expect(Array.map(results, (result) => leakedCanaries(result.core, [TEAM_GATE]))).toEqual([
      ["X"],
      ["X"],
    ]);
  });

  it("drops a second view's move of a block another view moved in the same pass", () => {
    const core = storyDoc("Launch", P1, P2, P3, P4);
    const views = [
      viewInput({ core, signature: PUBLIC_SIGNATURE, next: storyDoc("Launch", P2, P3, P1, P4) }),
      viewInput({ core, signature: TEAM_SIGNATURE, next: storyDoc("Launch", P2, P3, P4, P1) }),
    ];
    const result = foldViews({ core, views });

    expect(Array.map(views, (view) => Option.getOrNull(statusOf(result, view.signature)))).toEqual([
      CLEAN_FOLD,
      { _tag: "folded", dropped: 1, exact: true, drops: [{ reason: "duplicateBlock" }] },
    ]);
    expect(docJson(result.core)).toEqual(docJson(storyDoc("Launch", P2, P3, P1, P4)));
  });

  it("drops a pasted block that claims the id of a block hidden from the view and keeps the view's other edits", () => {
    const anchor = hiddenBlock(anchorIdOf(projected(SECTION_CORE, PUBLIC_SIGNATURE), "b:s1"));
    const result = foldViews({
      core: SECTION_CORE,
      views: [
        viewInput({
          core: SECTION_CORE,
          signature: PUBLIC_SIGNATURE,
          next: storyDoc(
            "Launch",
            paragraph("p0", text("abc")),
            paragraph("p1", text("forged")),
            anchor,
          ),
        }),
      ],
    });

    expect(Option.getOrNull(statusOf(result, PUBLIC_SIGNATURE))).toEqual({
      _tag: "folded",
      dropped: 1,
      exact: true,
      drops: [{ reason: "duplicateBlock" }],
    });
    expect(docJson(result.core)).toEqual(
      docJson(storyDoc("Launch", paragraph("p0", text("abc")), SECTION)),
    );
    expect(hiddenContent(result.core, PUBLIC_SIGNATURE)).toEqual(
      hiddenContent(SECTION_CORE, PUBLIC_SIGNATURE),
    );
    expect(blockIdProblems(result.core)).toEqual([]);
  });
});
