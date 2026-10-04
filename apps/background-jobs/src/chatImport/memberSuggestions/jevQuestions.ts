import type { JevMatchSignals, MatchConfidence } from "#chatImport/memberSuggestions/types";
import { choice, noul } from "@reintersect/effect/services";
import { Array, Record } from "effect";

export const CHAT_IMPORT_MATCH_JEV_QUESTIONS_VERSION = "2026-10-04.1";

export const NO_MATCH_OPTION = "none";

export const JEV_NOUL_KINDS = ["same", "firstNameOnly", "pointsElsewhere"] as const;

export type JevNoulKind = (typeof JEV_NOUL_KINDS)[number];

const MATCH_QUESTION =
  "Which person in `candidates` is the same human as `member`? Fancy fonts, emoji, clan or stream tags, pronouns, xX wrappers, leetspeak and look-alike letters from other alphabets are decoration, so compare the fields ending in ReadsAs. A shared first name, or a common nickname of it, is never enough on its own.";

const NO_MATCH =
  "No candidate is clearly the member: nobody fits, two or more could, the only link is a shared first name, or the candidate's username or email points to someone else.";

const candidatePath = (index: number) => `\`candidates[${index}]\``;

const SAME_PERSON_CRITERIA = {
  true: "Something besides a first name points to the member: their last name, a nickname of their first name together with their last name or its initial, a username or email built from the member's name or email name, or the member's full name written in another alphabet.",
  false:
    "Only a first name or a nickname of it is shared, the handle is unrelated to the member, the handle points to someone else, or the full name belongs to a different person.",
};

const noulQuestions = (index: number) =>
  ({
    same: noul(
      `Is the person in ${candidatePath(index)} the same human as \`member\`?`,
      SAME_PERSON_CRITERIA,
    ),
    firstNameOnly: noul(
      `Is a shared first name, or a common nickname of it, the only thing linking the person in ${candidatePath(index)} to \`member\`?`,
    ),
    pointsElsewhere: noul(
      `Does the username or email name of the person in ${candidatePath(index)} point to someone other than \`member\`, for example to a name in \`candidates[${index}].alsoLooksLike\`?`,
    ),
  }) satisfies { readonly [Kind in JevNoulKind]: unknown };

export const jevQuestionKey = (kind: JevNoulKind, label: string) => `${kind}_${label}`;

export const matchQuestions = (labels: ReadonlyArray<string>) =>
  Record.fromEntries([
    [
      "match",
      choice(
        MATCH_QUESTION,
        Record.fromEntries([
          [NO_MATCH_OPTION, NO_MATCH] as const,
          ...Array.map(
            labels,
            (label, index) => [label, `The person in ${candidatePath(index)}.`] as const,
          ),
        ]),
      ),
    ] as const,
    ...Array.flatMap(labels, (label, index) =>
      Array.map(
        Record.toEntries(noulQuestions(index)),
        ([kind, question]) => [jevQuestionKey(kind, label), question] as const,
      ),
    ),
  ]);

type JevThresholds = JevMatchSignals;

export const CHAT_IMPORT_MATCH_JEV_THRESHOLDS = {
  high: { choice: 0.8, same: 0.85, firstNameOnly: 0.3, pointsElsewhere: 0.3, otherSame: 0.5 },
  medium: { choice: 0.6, same: 0.7, firstNameOnly: 0.5, pointsElsewhere: 0.5, otherSame: 0.6 },
} satisfies { readonly high: JevThresholds; readonly medium: JevThresholds };

const passes = (signals: JevMatchSignals, thresholds: JevThresholds) =>
  signals.choice >= thresholds.choice &&
  signals.same >= thresholds.same &&
  signals.firstNameOnly <= thresholds.firstNameOnly &&
  signals.pointsElsewhere <= thresholds.pointsElsewhere &&
  signals.otherSame <= thresholds.otherSame;

export const jevMatchConfidence = (signals: JevMatchSignals): MatchConfidence => {
  if (passes(signals, CHAT_IMPORT_MATCH_JEV_THRESHOLDS.high)) return "high";
  if (passes(signals, CHAT_IMPORT_MATCH_JEV_THRESHOLDS.medium)) return "medium";

  return "low";
};

export const jevNoMatchConfidence = (probability: number): MatchConfidence => {
  if (probability >= CHAT_IMPORT_MATCH_JEV_THRESHOLDS.high.choice) return "high";
  if (probability >= CHAT_IMPORT_MATCH_JEV_THRESHOLDS.medium.choice) return "medium";

  return "low";
};
