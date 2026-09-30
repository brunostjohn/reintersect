import type { CallSummaryItemGeneration } from "#schema/generation";
import type { CallSummaryFigure, CallSummaryItem } from "#schema/summary";
import { Array, Match, pipe } from "effect";

const STRAY_CITE_TOKEN = /\s*[[(]\s*s\d+(?:\s*[,;]\s*s\d+)*\s*[\])]/g;

const EM_DASH = /\s*—\s*/g;

type TextualItem = Exclude<CallSummaryItem, CallSummaryFigure>;

type Field = readonly [path: string, value: string | null];

interface ExtraFields {
  readonly texts?: readonly Field[];
  readonly handles?: readonly Field[];
}

export interface NormalisedItem {
  readonly value: CallSummaryItem;
  readonly key: string;
  readonly texts: readonly Field[];
  readonly handles: readonly Field[];
}

export const cleanText = (text: string) =>
  text
    .replace(STRAY_CITE_TOKEN, "")
    .replace(EM_DASH, ", ")
    .replace(/[ \t]{2,}/g, " ")
    .trim();

export const dedupeKey = (text: string) => text.toLowerCase().replace(/\s+/g, " ");

const cited = (item: { readonly text: string; readonly cites: readonly string[] }) => ({
  text: cleanText(item.text),
  cites: Array.dedupe(item.cites),
});

const cleanDetails = (details: readonly string[]) =>
  pipe(
    details,
    Array.map(cleanText),
    Array.filter((detail) => detail.length > 0),
    Array.dedupeWith((left, right) => dedupeKey(left) === dedupeKey(right)),
  );

const textual = (value: TextualItem, extra: ExtraFields = {}): NormalisedItem => ({
  value,
  key: dedupeKey(value.text),
  texts: [["text", value.text], ...(extra.texts ?? [])],
  handles: extra.handles ?? [],
});

export const normaliseItem = Match.type<CallSummaryItemGeneration>().pipe(
  Match.discriminatorsExhaustive("kind")({
    point: (item) =>
      textual({ _tag: "point", ...cited(item), details: cleanDetails(item.details) }),
    agreement: (item) => textual({ _tag: "agreement", ...cited(item) }),
    question: (item) => {
      const answer =
        item.answer === null ? null : { text: cleanText(item.answer.text), by: item.answer.by };

      return textual(
        { _tag: "question", ...cited(item), askedBy: item.askedBy, answer },
        {
          texts: [["answer.text", answer?.text ?? null]],
          handles: [
            ["askedBy", item.askedBy],
            ["answer.by", answer?.by ?? null],
          ],
        },
      );
    },
    figure: (item): NormalisedItem => {
      const label = cleanText(item.label);
      const value = cleanText(item.value);

      return {
        value: {
          _tag: "figure",
          label,
          value,
          statedBy: item.statedBy,
          cites: Array.dedupe(item.cites),
        },
        key: dedupeKey(`${label} ${value}`),
        texts: [
          ["label", label],
          ["value", value],
        ],
        handles: [["statedBy", item.statedBy]],
      };
    },
    claim: (item) =>
      textual(
        { _tag: "claim", ...cited(item), statedBy: item.statedBy },
        { handles: [["statedBy", item.statedBy]] },
      ),
    concern: (item) =>
      textual(
        { _tag: "concern", ...cited(item), raisedBy: item.raisedBy, addressed: item.addressed },
        { handles: [["raisedBy", item.raisedBy]] },
      ),
    idea: (item) =>
      textual(
        { _tag: "idea", ...cited(item), by: item.by, backed: item.backed },
        { handles: [["by", item.by]] },
      ),
    lesson: (item) => textual({ _tag: "lesson", ...cited(item), tone: item.tone }),
    update: (item) =>
      textual(
        { _tag: "update", ...cited(item), owner: item.owner, status: item.status },
        { handles: [["owner", item.owner]] },
      ),
    quote: (item) =>
      textual({ _tag: "quote", ...cited(item), by: item.by }, { handles: [["by", item.by]] }),
  }),
);
