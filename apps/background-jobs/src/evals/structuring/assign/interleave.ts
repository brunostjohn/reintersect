import { CORPUS, CORPUS_VERSION } from "@reintersect/chat-structuring/corpus";
import { interleave, scriptIssues } from "@reintersect/chat-structuring/script";
import { Array } from "effect";

const THREADS_PER_CIRCLE = 3;

const FIRST_SEED = 7;

const SMALLTALK_PER_CIRCLE = 6;

const SMALLTALK_LINES = ["morning", "lol", "brb", "nice one", "back in 5"] as const;

const START_AT = "2026-10-05T09:00:00.000Z";

export const INTERLEAVE_VERSION = `${CORPUS_VERSION}+interleave-${THREADS_PER_CIRCLE}-seed${FIRST_SEED}`;

export const interleaveCorpus = () =>
  Array.map(
    Array.chunksOf(
      Array.filter(CORPUS, ({ circles }) => circles.length === 1),
      THREADS_PER_CIRCLE,
    ),
    (threads, index) =>
      interleave({
        id: `interleave-${index + 1}`,
        title: `Interleave ${index + 1}`,
        description: `${Array.join(
          Array.map(threads, ({ id }) => id),
          ", ",
        )} interleaved in one circle`,
        seed: FIRST_SEED + index,
        startAt: START_AT,
        circle: { id: "mixed", name: "Mixed", source: "native" },
        threads,
        smalltalk: { lines: SMALLTALK_LINES, count: SMALLTALK_PER_CIRCLE },
      }),
  );

export const interleaveIssues = () =>
  Array.flatMap(interleaveCorpus(), (script) =>
    Array.map(scriptIssues(script), (issue) => `${script.id}: ${issue}`),
  );
