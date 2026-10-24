import type { PromiseCheckVerdictName } from "@reintersect/chat-structuring/contract";
import type { PromiseCheckEffect, PromiseCheckVerdict } from "#dmExtras/promises/checkVerdict";
import type { CheckLabel } from "#evals/structuring/promise/checkReplaySchema";
import { precisionRecall } from "@reintersect/chat-structuring/metrics";
import { Array, Match, Option, Record } from "effect";

export const CHECK_VERDICTS = [
  "stands",
  "moved",
  "closed",
  "done",
  "not_a_promise",
] as const satisfies ReadonlyArray<PromiseCheckVerdictName>;

const ENDED: ReadonlyArray<PromiseCheckVerdictName> = ["moved", "closed", "done"];

const CLOSING: ReadonlyArray<PromiseCheckEffect> = ["closed", "done", "dropped"];

export interface CheckReading {
  readonly verdict: PromiseCheckVerdictName;
  readonly effect: PromiseCheckEffect;
  readonly evidenceMessageId: string | null;
  readonly confidence: number | null;
}

export const readingOf = (verdict: PromiseCheckVerdict, effect: PromiseCheckEffect): CheckReading =>
  Match.value(verdict).pipe(
    Match.tag(
      "Stands",
      (): CheckReading => ({
        verdict: "stands",
        effect,
        evidenceMessageId: null,
        confidence: null,
      }),
    ),
    Match.tag(
      "Moved",
      ({ messageId, confidence }): CheckReading => ({
        verdict: "moved",
        effect,
        evidenceMessageId: messageId,
        confidence,
      }),
    ),
    Match.tag(
      "Closed",
      ({ messageId, confidence }): CheckReading => ({
        verdict: "closed",
        effect,
        evidenceMessageId: messageId,
        confidence,
      }),
    ),
    Match.tag(
      "Done",
      ({ messageId, confidence }): CheckReading => ({
        verdict: "done",
        effect,
        evidenceMessageId: messageId,
        confidence,
      }),
    ),
    Match.tag(
      "NotPromise",
      ({ messageId, confidence }): CheckReading => ({
        verdict: "not_a_promise",
        effect,
        evidenceMessageId: Option.getOrNull(messageId),
        confidence,
      }),
    ),
    Match.exhaustive,
  );

export interface JudgedCheck {
  readonly label: CheckLabel;
  readonly reading: CheckReading;
}

export const scoreChecks = (judged: ReadonlyArray<JudgedCheck>) => {
  const count = (keep: (check: JudgedCheck) => boolean) => Array.filter(judged, keep).length;
  const ended = Array.filter(judged, ({ label }) => Array.contains(ENDED, label.verdict));
  const caught = (keep: (check: JudgedCheck) => boolean) => Array.filter(ended, keep).length;

  return {
    rows: judged.length,
    right: count(({ label, reading }) => label.verdict === reading.verdict),
    perVerdict: Record.fromEntries(
      Array.map(CHECK_VERDICTS, (verdict) => {
        const truePositives = count(
          ({ label, reading }) => label.verdict === verdict && reading.verdict === verdict,
        );
        const predicted = count(({ reading }) => reading.verdict === verdict);
        const actual = count(({ label }) => label.verdict === verdict);

        return [
          verdict,
          {
            labelled: actual,
            predicted,
            right: truePositives,
            ...precisionRecall({ truePositives, predicted, actual }),
          },
        ] as const;
      }),
    ),
    confusion: Record.fromEntries(
      Array.map(
        CHECK_VERDICTS,
        (labelled) =>
          [
            labelled,
            Record.fromEntries(
              Array.map(
                CHECK_VERDICTS,
                (predicted) =>
                  [
                    predicted,
                    count(
                      ({ label, reading }) =>
                        label.verdict === labelled && reading.verdict === predicted,
                    ),
                  ] as const,
              ),
            ),
          ] as const,
      ),
    ),
    closures: {
      labelled: ended.length,
      changed: caught(({ reading }) => reading.effect !== "notice"),
      asLabelled: caught(({ label, reading }) => label.verdict === reading.verdict),
      citingLabelledLine: caught(
        ({ label, reading }) =>
          label.verdict === reading.verdict &&
          label.evidenceMessageId !== null &&
          label.evidenceMessageId === reading.evidenceMessageId,
      ),
    },
    falseClosures: count(
      ({ label, reading }) => label.verdict === "stands" && Array.contains(CLOSING, reading.effect),
    ),
    falseMoves: count(
      ({ label, reading }) => label.verdict === "stands" && reading.effect === "redated",
    ),
  };
};

export type CheckScore = ReturnType<typeof scoreChecks>;

export const scoreCheckSlices = (judged: ReadonlyArray<JudgedCheck>) => ({
  all: scoreChecks(judged),
  notHard: scoreChecks(Array.filter(judged, ({ label }) => !label.hard)),
});
