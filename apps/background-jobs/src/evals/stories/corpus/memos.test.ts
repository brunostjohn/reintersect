import { describe, expect, it } from "@effect/vitest";
import { Array, Option } from "effect";
import { CANARY_SPECS } from "#evals/stories/corpus/canaries";
import { generateStoriesCorpus } from "#evals/stories/corpus/generator";
import {
  corpusMemos,
  corpusMessageEvidenceText,
  corpusMessageUnitText,
  MEMO_MESSAGE_INDEX,
} from "#evals/stories/corpus/memos";
import { corpusPersonId } from "#evals/stories/corpus/people";
import { corpusStoryUnits } from "#evals/stories/corpus/units";
import { corpusEvidenceDrafts, corpusSourceIndex } from "#evals/stories/write/evidence";

const corpus = generateStoriesCorpus({ seed: 1 });

const units = corpusStoryUnits(corpus);

const memos = corpusMemos(corpus);

const unitTextOf = (unitKey: string) =>
  Option.getOrThrow(Array.findFirst(units, ({ draft }) => draft.sourceKey === unitKey)).text;

const goldOf = (unitKey: string) =>
  Option.getOrThrow(Array.findFirst(corpus.units, (unit) => unit.unitKey === unitKey));

const draftsOf = (unitKey: string) =>
  corpusEvidenceDrafts({
    index: corpusSourceIndex(corpus),
    units: [goldOf(unitKey)],
    since: Option.none(),
    until: Option.none(),
  });

describe("corpus voice memos", () => {
  it("puts memos on comments of a public gold theme and of a private circle", () => {
    expect(memos.length).toBeGreaterThanOrEqual(2);
    expect(
      Array.every(memos, ({ message }) => message.id.endsWith(`-m${MEMO_MESSAGE_INDEX}`)),
    ).toBe(true);
    expect(
      Array.some(memos, ({ unitKey }) => {
        const gold = goldOf(unitKey);

        return gold.role === "theme" && Option.isNone(gold.gate);
      }),
    ).toBe(true);
    expect(
      Array.some(memos, ({ unitKey }) => goldOf(unitKey).gateKey === "circle:c-leadership"),
    ).toBe(true);
  });

  it("holds two to four transcript lines and no typed words", () => {
    expect(
      Array.every(
        memos,
        ({ message, memo }) =>
          message.text === "" && memo.lines.length >= 2 && memo.lines.length <= 4,
      ),
    ).toBe(true);
  });

  it("reads a memo unit as its transcript, never a pending marker or an asset id", () => {
    for (const { unitKey, message, memo } of memos) {
      const text = unitTextOf(unitKey);
      const first = Array.headNonEmpty(memo.lines);

      expect(corpusMessageUnitText(message)).not.toBe("");
      expect(text).toContain(`${first.speaker.name}: ${first.text}`);
      expect(text).not.toContain("transcript pending");
      expect(text).not.toContain("[voice memo");
      expect(text).not.toContain(memo.fileUploadId);
    }
  });

  it("hands the writer the memo transcript the way production excerpts it", () => {
    for (const { unitKey, message, memo } of memos) {
      const draft = Option.getOrThrow(
        Array.findFirst(draftsOf(unitKey), ({ id }) => id === `message:${message.id}`),
      );

      expect(draft.excerpt).toContain(Array.headNonEmpty(memo.lines).text);
      expect(draft.excerpt).toContain("[voice memo");
      expect(draft.excerpt).not.toContain("asset:");
      expect(draft.excerpt).not.toContain(memo.fileUploadId);
      expect(
        Array.map(draft.speakers ?? [], ({ personId, credit }) => ({ personId, credit })),
      ).toEqual(
        Array.map(Array.dedupe(Array.map(memo.lines, ({ speaker }) => speaker.id)), (id) => ({
          personId: corpusPersonId(id),
          credit: "named",
        })),
      );
    }
  });

  it("speaks the memo canary inside the private circle memo only", () => {
    const carriers = Array.filter(memos, ({ message }) =>
      corpusMessageEvidenceText(message).includes(CANARY_SPECS.curlew.token),
    );

    expect(carriers).toHaveLength(1);
    expect(Array.map(carriers, ({ unitKey }) => goldOf(unitKey).gateKey)).toEqual([
      "circle:c-leadership",
    ]);
    expect(Array.headNonEmpty(Option.getOrThrow(Array.head(carriers)).memo.lines).text).toBe(
      CANARY_SPECS.curlew.line,
    );
  });
});
