import type { ChatScript } from "./schema.ts";
import type { EmpiricalGapModel, GapModel, LognormalGapModel, Prng } from "./types.ts";
import { Array, Match, Option, Order, pipe, Record } from "effect";
import { SMALLTALK } from "#contract/index";
import { scriptMessages } from "./timeline.ts";

export const DEFAULT_GAP_MODEL: LognormalGapModel = {
  kind: "lognormal",
  medianMs: 51_000,
  sigma: 1.1,
  minMs: 1000,
  maxMs: 15 * 60_000,
};

const sampleLognormal = (model: LognormalGapModel, prng: Prng) => {
  const radius = Math.sqrt(-2 * Math.log(1 - prng.float()));
  const normal = radius * Math.cos(2 * Math.PI * prng.float());
  const value = model.medianMs * Math.exp(model.sigma * normal);

  return Math.round(Math.min(model.maxMs, Math.max(model.minMs, value)));
};

const sampleEmpirical = (model: EmpiricalGapModel, prng: Prng) => {
  const sorted = Array.sort(model.samplesMs, Order.number);
  const position = prng.float() * (sorted.length - 1);
  const lower = Array.unsafeGet(sorted, Math.floor(position));
  const upper = Array.unsafeGet(sorted, Math.ceil(position));

  return Math.round(lower + (upper - lower) * (position - Math.floor(position)));
};

export const sampleGapMs = (model: GapModel, prng: Prng) =>
  Match.value(model).pipe(
    Match.discriminatorsExhaustive("kind")({
      lognormal: (lognormal) => sampleLognormal(lognormal, prng),
      empirical: (empirical) => sampleEmpirical(empirical, prng),
    }),
  );

export const conversationGapsMs = (script: ChatScript) =>
  pipe(
    scriptMessages(script),
    Array.filter(({ gold }) => gold !== SMALLTALK),
    Array.groupBy(({ gold }) => gold),
    Record.values,
    Array.flatMap((messages) =>
      Array.map(Array.zip(messages, Array.drop(messages, 1)), ([a, b]) => b.atMs - a.atMs),
    ),
  );

export const empiricalGapModel = (scripts: ReadonlyArray<ChatScript>) =>
  Array.match(Array.flatMap(scripts, conversationGapsMs), {
    onEmpty: () => Option.none<EmpiricalGapModel>(),
    onNonEmpty: (samplesMs) => Option.some<EmpiricalGapModel>({ kind: "empirical", samplesMs }),
  });
