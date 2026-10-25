import type {
  AddsDiversityOptions,
  Embedding,
  SamplesToEvictOptions,
  SpeechPurityInput,
  VoiceSample,
} from "./types.ts";
import { Array, Order, pipe } from "effect";
import { DIVERSITY_MAX, PURITY_MIN } from "#constants";
import { cosine } from "#match";

interface EvictionState {
  readonly remaining: ReadonlyArray<VoiceSample>;
  readonly evicted: ReadonlyArray<string>;
}

interface EvictUntilOptions extends EvictionState {
  readonly inScope: (sample: VoiceSample) => boolean;
  readonly cap: number;
}

interface RankedSample {
  readonly sample: VoiceSample;
  readonly redundancy: number;
}

const victimFirst = Order.combineAll([
  Order.reverse(Order.mapInput(Order.number, (ranked: RankedSample) => ranked.redundancy)),
  Order.mapInput(Order.number, (ranked: RankedSample) => ranked.sample.createdAtMs),
  Order.mapInput(Order.string, (ranked: RankedSample) => ranked.sample.id),
]);

export const isPureWindowSet = (embeddings: ReadonlyArray<Embedding>) =>
  Array.every(embeddings, (embedding, index) =>
    Array.every(
      Array.drop(embeddings, index + 1),
      (other) => cosine(embedding, other) >= PURITY_MIN,
    ),
  );

export const addsDiversity = ({ sample, existing }: AddsDiversityOptions) =>
  Array.every(existing, (known) => cosine(sample, known.embedding) < DIVERSITY_MAX);

export const speechPurity = ({ speechMs, cleanSpeechMs }: SpeechPurityInput) =>
  speechMs > 0 ? Math.min(1, cleanSpeechMs / speechMs) : 0;

const redundancy = (sample: VoiceSample, remaining: ReadonlyArray<VoiceSample>) =>
  pipe(
    remaining,
    Array.filter((other) => other.id !== sample.id && other.channel === sample.channel),
    Array.reduce(Number.NEGATIVE_INFINITY, (highest, other) =>
      Math.max(highest, cosine(sample.embedding, other.embedding)),
    ),
  );

const pickVictim = (
  scope: Array.NonEmptyReadonlyArray<VoiceSample>,
  remaining: ReadonlyArray<VoiceSample>,
) => {
  const unlabeled = Array.filter(scope, (sample) => sample.source !== "label");
  const pool = Array.isNonEmptyReadonlyArray(unlabeled) ? unlabeled : scope;

  const ranked = Array.map(pool, (sample) => ({
    sample,
    redundancy: redundancy(sample, remaining),
  }));

  return Array.min(ranked, victimFirst).sample;
};

const evictUntil = ({ remaining, evicted, inScope, cap }: EvictUntilOptions): EvictionState => {
  const scope = Array.filter(remaining, inScope);

  if (scope.length <= cap || !Array.isNonEmptyReadonlyArray(scope)) return { remaining, evicted };

  const victim = pickVictim(scope, remaining);

  return evictUntil({
    remaining: Array.filter(remaining, (sample) => sample.id !== victim.id),
    evicted: [...evicted, victim.id],
    inScope,
    cap,
  });
};

export const samplesToEvict = ({ samples, caps }: SamplesToEvictOptions) => {
  const channels = pipe(
    samples,
    Array.map((sample) => sample.channel),
    Array.dedupe,
    Array.sort(Order.string),
  );

  const initial: EvictionState = { remaining: samples, evicted: [] };

  const capped = Array.reduce(channels, initial, (state, channel) =>
    evictUntil({ ...state, inScope: (sample) => sample.channel === channel, cap: caps.perChannel }),
  );

  return evictUntil({ ...capped, inScope: () => true, cap: caps.total }).evicted;
};
