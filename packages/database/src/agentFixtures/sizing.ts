export type AssistantWeight = "acknowledgement" | "terse" | "median" | "long" | "heavy" | "monster";

export type UserWeight = "oneLiner" | "wrapped" | "multiPara" | "pasted";

export type TranscriptShape = "measured" | "uniform" | "monster";

interface Bucket<Weight> {
  weight: Weight;
  share: number;
  approxPx: number;
}

const MEASURED_ASSISTANT: Bucket<AssistantWeight>[] = [
  { weight: "acknowledgement", share: 0.06, approxPx: 150 },
  { weight: "terse", share: 0.18, approxPx: 320 },
  { weight: "median", share: 0.3, approxPx: 520 },
  { weight: "long", share: 0.28, approxPx: 1050 },
  { weight: "heavy", share: 0.13, approxPx: 1900 },
  { weight: "monster", share: 0.05, approxPx: 4200 },
];

const MEASURED_USER: Bucket<UserWeight>[] = [
  { weight: "oneLiner", share: 0.16, approxPx: 72 },
  { weight: "wrapped", share: 0.3, approxPx: 180 },
  { weight: "multiPara", share: 0.35, approxPx: 480 },
  { weight: "pasted", share: 0.19, approxPx: 1100 },
];

const UNIFORM_ASSISTANT: Bucket<AssistantWeight>[] = [{ weight: "long", share: 1, approxPx: 1050 }];

const UNIFORM_USER: Bucket<UserWeight>[] = [{ weight: "oneLiner", share: 1, approxPx: 72 }];

const MONSTER_ASSISTANT: Bucket<AssistantWeight>[] = [
  { weight: "median", share: 0.15, approxPx: 520 },
  { weight: "long", share: 0.3, approxPx: 1050 },
  { weight: "heavy", share: 0.35, approxPx: 1900 },
  { weight: "monster", share: 0.2, approxPx: 4200 },
];

const MONSTER_USER: Bucket<UserWeight>[] = [
  { weight: "oneLiner", share: 0.25, approxPx: 72 },
  { weight: "wrapped", share: 0.25, approxPx: 180 },
  { weight: "multiPara", share: 0.25, approxPx: 480 },
  { weight: "pasted", share: 0.25, approxPx: 1100 },
];

const ASSISTANT_BUCKETS: Record<TranscriptShape, Bucket<AssistantWeight>[]> = {
  measured: MEASURED_ASSISTANT,
  uniform: UNIFORM_ASSISTANT,
  monster: MONSTER_ASSISTANT,
};

const USER_BUCKETS: Record<TranscriptShape, Bucket<UserWeight>[]> = {
  measured: MEASURED_USER,
  uniform: UNIFORM_USER,
  monster: MONSTER_USER,
};

const GOLDEN_RATIO_CONJUGATE = 0.618_033_988_749_895;

const ASSISTANT_PHASE = 0.137;
const USER_PHASE = 0.719;

const lowDiscrepancyRoll = (index: number, phase: number) =>
  (phase + (index + 1) * GOLDEN_RATIO_CONJUGATE) % 1;

const pick = <Weight>(buckets: Bucket<Weight>[], roll: number) =>
  buckets.reduce<{ chosen: Bucket<Weight>; remaining: number }>(
    (carried, bucket) =>
      carried.remaining <= 0
        ? carried
        : { chosen: bucket, remaining: carried.remaining - bucket.share },
    { chosen: buckets[0], remaining: roll },
  ).chosen;

export const isTranscriptShape = (value: string): value is TranscriptShape =>
  value === "measured" || value === "uniform" || value === "monster";

export const transcriptShape = (value: string | undefined): TranscriptShape =>
  value !== undefined && isTranscriptShape(value) ? value : "measured";

interface WeightAtOptions {
  shape: TranscriptShape;
  index: number;
}

const assistantBucketAt = ({ shape, index }: WeightAtOptions) =>
  pick(ASSISTANT_BUCKETS[shape], lowDiscrepancyRoll(index, ASSISTANT_PHASE));

const userBucketAt = ({ shape, index }: WeightAtOptions) =>
  pick(USER_BUCKETS[shape], lowDiscrepancyRoll(index, USER_PHASE));

export const assistantWeightAt = (options: WeightAtOptions) => assistantBucketAt(options).weight;

export const userWeightAt = (options: WeightAtOptions) => userBucketAt(options).weight;

export const approximatePitch = (options: WeightAtOptions) => ({
  assistant: assistantBucketAt(options).approxPx,
  user: userBucketAt(options).approxPx,
});
