import type { StoryBlockView } from "#stories/write/types";
import { describe, expect, it } from "@effect/vitest";
import { Array, Option } from "effect";
import {
  block,
  deleteBlock,
  EDITED_AT,
  foldHistory,
  paragraph,
  passContext,
  reviseBlock,
  sentence,
  submitted,
  titleBlock,
} from "#stories/write/testFixtures";
import { validateUpdate } from "./index.ts";

const requested = (overrides: Partial<StoryBlockView> = {}) =>
  block("r1", { owner: "requested", lastHumanEditAt: Option.some(EDITED_AT), ...overrides });

const contextWith = (
  blocks: ReadonlyArray<StoryBlockView>,
  unsettled: ReadonlyArray<string> = [],
) => passContext({ blocks: [titleBlock, ...blocks], unsettledBlockIds: new Set(unsettled) });

const override = (cite: string, why = "The launch date changed after the request.") =>
  reviseBlock("r1", {
    paragraphs: [paragraph(sentence("The launch moved to Friday.", cite))],
    why,
    overridesHuman: true,
    contradictingEvidence: [cite],
  });

const kinds = (problems: ReadonlyArray<{ readonly kind: string }>) =>
  Array.map(problems, ({ kind }) => kind);

describe("validateUpdate on blocks someone asked for", () => {
  it("revises a settled requested block with newer contradicting evidence", () => {
    const op = override("e2");
    const result = validateUpdate(contextWith([requested()]), submitted([op]));

    expect(result).toStrictEqual({ ops: [op], problems: [], drops: [] });
  });

  it("holds a requested block against evidence from before the request", () => {
    const result = validateUpdate(contextWith([requested()]), submitted([override("e1")]));

    expect(result.ops).toStrictEqual([]);
    expect(kinds(result.problems)).toContain("humanEdit");
  });

  it("holds a requested block when the override doesn't say why", () => {
    const result = validateUpdate(contextWith([requested()]), submitted([override("e2", " ")]));

    expect(result.ops).toStrictEqual([]);
    expect(kinds(result.problems)).toContain("humanEdit");
  });

  it("deletes or folds a settled requested block only through the override path", () => {
    const remove = deleteBlock("r1", {
      why: "The plan it asked for was dropped after the request.",
      overridesHuman: true,
      contradictingEvidence: ["e2"],
    });
    const fold = foldHistory(["r1", "h1"], {
      sentences: [sentence("The launch moved to Friday.", "e2")],
      why: "The newer plan replaces both entries.",
      overridesHuman: true,
      contradictingEvidence: ["e2"],
    });
    const history = [requested({ region: "history" }), block("h1", { region: "history" })];

    expect(validateUpdate(contextWith([requested()]), submitted([remove])).ops).toStrictEqual([
      remove,
    ]);
    expect(validateUpdate(contextWith(history), submitted([fold])).ops).toStrictEqual([fold]);
  });

  it("holds a delete or fold of a requested block that doesn't override with newer evidence", () => {
    const stale = deleteBlock("r1", { overridesHuman: true, contradictingEvidence: ["e1"] });
    const silent = deleteBlock("r1");

    expect(validateUpdate(contextWith([requested()]), submitted([stale])).ops).toStrictEqual([]);
    expect(validateUpdate(contextWith([requested()]), submitted([silent])).ops).toStrictEqual([]);
  });

  it("never folds or deletes a writer block a person edited, whatever the evidence", () => {
    const edited = block("r1", { region: "history", lastHumanEditAt: Option.some(EDITED_AT) });
    const remove = deleteBlock("r1", { overridesHuman: true, contradictingEvidence: ["e2"] });
    const fold = foldHistory(["r1", "h1"], {
      sentences: [sentence("The launch moved to Friday.", "e2")],
      overridesHuman: true,
      contradictingEvidence: ["e2"],
    });
    const ctx = contextWith([edited, block("h1", { region: "history" })]);

    expect(kinds(validateUpdate(ctx, submitted([remove])).problems)).toContain("humanEdit");
    expect(validateUpdate(ctx, submitted([remove])).ops).toStrictEqual([]);
    expect(validateUpdate(ctx, submitted([fold])).ops).toStrictEqual([]);
  });

  it("drops any op on a requested block still inside its undo window", () => {
    const result = validateUpdate(contextWith([requested()], ["r1"]), submitted([override("e2")]));

    expect(result.drops).toStrictEqual([{ opIndex: 0, reason: "requestedBlock" }]);
    expect(result.ops).toStrictEqual([]);
  });

  it("drops ops on a requested block with no request time to weigh evidence against", () => {
    const result = validateUpdate(
      contextWith([requested({ lastHumanEditAt: Option.none() })]),
      submitted([override("e2")]),
    );

    expect(result.drops).toStrictEqual([{ opIndex: 0, reason: "requestedBlock" }]);
  });

  it("never touches a block a person wrote from scratch", () => {
    const result = validateUpdate(
      contextWith([requested({ owner: "person" })]),
      submitted([override("e2")]),
    );

    expect(result.drops).toStrictEqual([{ opIndex: 0, reason: "personBlock" }]);
    expect(result.ops).toStrictEqual([]);
  });
});
