import type { Mark } from "@tiptap/pm/model";
import { describe, expect, it } from "@effect/vitest";
import { Fragment, Slice } from "@tiptap/pm/model";
import { ReplaceStep } from "@tiptap/pm/transform";
import { Array, Option } from "effect";
import { gated, paragraph, storyDoc, testSignature, text } from "#testing/index";
import { MAX_ALIGNED_KEYS, MAX_STORY_VIEW_NODE_SIZE } from "./constants.ts";
import { foldOptions, schema, TEAM, viewInput } from "./fold.fixtures.ts";
import { foldPass } from "./fold.ts";
import { guardStep } from "./guard.ts";
import { recreateSteps } from "./recreate.ts";
import { alignKeys } from "./tokens.ts";

const LONG = "a".repeat(150_000);

const CORE = storyDoc("T", paragraph("p1", text(LONG)));

const PUBLIC = testSignature();

describe("view size cap", () => {
  it("rejects a view over the cap for the pass and leaves the core alone", () => {
    const next = storyDoc("T", paragraph("p1", text("b".repeat(MAX_STORY_VIEW_NODE_SIZE))));
    const result = foldPass(
      foldOptions({ core: CORE, views: [viewInput({ core: CORE, signature: PUBLIC, next })] }),
    );

    expect(result.views.get(PUBLIC.sigHash)).toEqual({ _tag: "rejected", reason: "tooLarge" });
    expect(result.changed).toBe(false);
    expect(result.core.eq(CORE)).toBe(true);
  });
});

describe("large textblock diffs", () => {
  it("aligns keys past the cap as one whole change", () => {
    const keys = Array.makeBy(MAX_ALIGNED_KEYS, () => "t");

    expect(alignKeys(keys, [...keys, "u"])).toEqual([
      { _tag: "Change", base: 0, baseLength: keys.length, next: 0, nextLength: keys.length + 1 },
    ]);
  });

  it("replaces a ~300 KB textblock whole and still lands exactly on the edit", () => {
    const base = storyDoc("T", paragraph("p1", text(LONG), text(LONG)));
    const next = storyDoc("T", paragraph("p1", text(`${LONG}!${LONG}`)));
    const { transform, exact } = recreateSteps(base, next, { schema });

    expect(exact).toBe(true);
    expect(transform.steps).toHaveLength(1);
    expect(transform.doc.eq(next)).toBe(true);
  });

  it("folds an edit to a ~300 KB textblock under the view cap", () => {
    const next = storyDoc("T", paragraph("p1", text(`${LONG}!${LONG}`)));
    const core = storyDoc("T", paragraph("p1", text(`${LONG}${LONG}`)));
    const result = foldPass(
      foldOptions({ core, views: [viewInput({ core, signature: PUBLIC, next })] }),
    );

    expect(result.views.get(PUBLIC.sigHash)).toMatchObject({ _tag: "folded", dropped: 0 });
    expect(result.core.child(1).textContent).toBe(`${LONG}!${LONG}`);
  });
});

describe("gate guard past the alignment cap", () => {
  const filler = "a".repeat(MAX_ALIGNED_KEYS);
  const doc = storyDoc("T", paragraph("p1", text(filler), gated("secret", TEAM), text(filler)));
  const block = doc.child(1);
  const from = doc.child(0).nodeSize + 1;
  const gate = Option.getOrThrow(Array.head(block.child(1).marks));

  const replaceWith = (secretMarks: ReadonlyArray<Mark>) =>
    new ReplaceStep(
      from,
      from + block.content.size,
      new Slice(
        Fragment.fromArray([
          schema.text(filler),
          schema.text("secret", secretMarks),
          schema.text(`${filler}!`),
        ]),
        0,
        0,
      ),
    );

  const guardOf = (secretMarks: ReadonlyArray<Mark>) =>
    Option.getOrNull(
      guardStep(replaceWith(secretMarks), { signature: testSignature(TEAM), doc, schema }),
    );

  it("drops a whole replace that strips a gate mark it can't align", () => {
    expect(guardOf([])).toEqual({ reason: "gateRemoved" });
  });

  it("keeps a whole replace that carries every gated run through", () => {
    expect(guardOf([gate])).toBeNull();
  });
});
