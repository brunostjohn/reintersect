import { describe, expect, it } from "@effect/vitest";
import {
  BOLD,
  bulletList,
  listItem,
  paragraph,
  storyDoc,
  storyTestSchema,
  text,
} from "#testing/index";
import {
  anchorIdFor,
  hiddenBlock,
  hiddenInline,
  recreatePairArbitrary,
  touchedAnchors,
} from "./recreate.arbitraries.ts";
import { recreateSteps } from "./recreate.ts";

const schema = storyTestSchema();

const INLINE_ANCHOR = hiddenInline(anchorIdFor("i1"));

describe("recreateSteps", () => {
  it.prop(
    "turns base into next without skipping a step or touching an anchor",
    [recreatePairArbitrary],
    ([{ base, next }]) => {
      const { transform, exact, skipped } = recreateSteps(base, next, { schema });

      expect(skipped).toBe(0);
      expect(exact).toBe(true);
      expect(touchedAnchors(base, transform)).toEqual([]);
    },
    { fastCheck: { numRuns: 300 } },
  );

  it("emits no steps for equal documents", () => {
    const blocks = [
      paragraph("p1", text("a"), INLINE_ANCHOR),
      hiddenBlock(anchorIdFor("b1")),
      bulletList("l1", listItem("i1", paragraph("i1p", text("b")))),
    ];
    const { transform, exact, skipped } = recreateSteps(
      storyDoc("T", ...blocks),
      storyDoc("T", ...blocks),
      { schema },
    );

    expect({ exact, skipped, steps: transform.steps.length }).toEqual({
      exact: true,
      skipped: 0,
      steps: 0,
    });
  });

  it("treats split text runs with equal marks as the same document", () => {
    const { transform, exact, skipped } = recreateSteps(
      storyDoc("T", paragraph("p1", text("a", BOLD), text("b", BOLD))),
      storyDoc("T", paragraph("p1", text("ab", BOLD))),
      { schema },
    );

    expect({ exact, skipped, steps: transform.steps.length }).toEqual({
      exact: true,
      skipped: 0,
      steps: 0,
    });
  });

  it("refuses to move an inline anchor into another block and counts it", () => {
    const base = storyDoc("T", paragraph("p1", text("ab"), INLINE_ANCHOR, text("cd")));
    const { transform, exact, skipped } = recreateSteps(
      base,
      storyDoc("T", paragraph("p1", text("ab")), paragraph("p2", INLINE_ANCHOR, text("cd"))),
      { schema },
    );

    expect(exact).toBe(false);
    expect(skipped).toBeGreaterThan(0);
    expect(transform.steps).toHaveLength(0);
    expect(touchedAnchors(base, transform)).toEqual([]);
  });
});
