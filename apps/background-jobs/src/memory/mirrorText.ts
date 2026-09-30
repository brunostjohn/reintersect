import type { MemoryRecordResult } from "@reintersect/agent-memory";
import { normalizeMemoryText, scrubSecretShapes } from "@reintersect/agent-memory";
import { Array, Option, pipe } from "effect";

const MIRROR_MEMORY_CHAR_CAP = 600;
const SENTENCE_BOUNDARY = /[.!?]["')\]]?(?=\s|$)/gu;

export const clipAtSentence = (text: string) => {
  if (text.length <= MIRROR_MEMORY_CHAR_CAP) return text;

  const head = text.slice(0, MIRROR_MEMORY_CHAR_CAP);

  return pipe(
    Array.fromIterable(head.matchAll(SENTENCE_BOUNDARY)),
    Array.last,
    Option.filter((match) => match.index >= MIRROR_MEMORY_CHAR_CAP / 2),
    Option.match({
      onNone: () => `${head.trimEnd()}…`,
      onSome: (match) => head.slice(0, match.index + match[0].length),
    }),
  );
};

export const mirrorMemoryText = (text: string) =>
  clipAtSentence(scrubSecretShapes(normalizeMemoryText(text)));

export const mirrorOperation = ({ added, superseded }: MemoryRecordResult) => {
  if (superseded.length > 0) return "superseded" as const;

  return added.length > 0 ? ("added" as const) : ("unchanged" as const);
};
