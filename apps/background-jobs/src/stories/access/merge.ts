import type {
  LoadMergeCompatibilityOptions,
  MergeCompatibilityOptions,
  MergeGate,
  MergeRefusal,
  PersonMergeGateOptions,
} from "./types.ts";
import { StoryAudience, type StoryGate } from "@reintersect/effect/schema";
import { Effect, Either, Equal, Option, pipe } from "effect";
import { covers } from "./covers.ts";
import { readersOfAudience } from "./readers.ts";
import { Readers } from "./types.ts";

export const personMergeGate = ({ source, target }: PersonMergeGateOptions) =>
  Equal.equals(source, target)
    ? Option.some<StoryGate | null>(null)
    : StoryAudience.$match(source, {
        Workspace: () => Option.none<StoryGate | null>(),
        Gated: ({ gate }) => Option.some<StoryGate | null>(gate),
      });

const everySourceReaderReadsTarget = ({ source, target }: MergeCompatibilityOptions) =>
  Equal.equals(source.audience, target.audience) ||
  Readers.$match(target.readers, {
    AllActiveMembers: () => true,
    Members: ({ memberIds }) =>
      covers({
        audienceReaders: source.readers,
        audienceSealed: false,
        gateReaders: Option.some(memberIds),
      }),
  });

export const mergeCompatibility = (options: MergeCompatibilityOptions) =>
  pipe(
    personMergeGate({ source: options.source.audience, target: options.target.audience }),
    Option.filter(() => everySourceReaderReadsTarget(options)),
    Option.map((gate): MergeGate => ({ gate })),
    Either.fromOption((): MergeRefusal => "narrowerTarget"),
  );

export const loadMergeCompatibility = Effect.fn("stories.access.loadMergeCompatibility")(
  function* ({ organizationId, source, target }: LoadMergeCompatibilityOptions) {
    const sourceReaders = yield* readersOfAudience({ organizationId, audience: source });
    const targetReaders = yield* readersOfAudience({ organizationId, audience: target });

    return mergeCompatibility({
      source: { audience: source, readers: sourceReaders },
      target: { audience: target, readers: targetReaders },
    });
  },
);
