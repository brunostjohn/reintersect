import type { StoryWriteRefreshCause } from "#stories/jobs/types";
import type { StoryPassContext } from "#stories/write/types";
import type {
  SpeakersRelabeledCause,
  StorySpeakerChange,
  StorySpeakerCreditFact,
} from "./types.ts";
import { probablyNamed } from "@reintersect/effect/calls";
import { sourcesEvidenceRefs } from "@reintersect/story-doc";
import { Array, Order, Predicate, pipe } from "effect";

type RelabelScope = Pick<StoryPassContext, "evidence" | "covered">;

const KEY_ORDER = Order.mapInput(
  Order.tuple(Order.string, Order.number),
  (key: string) => [key.slice(0, 1), Number.parseInt(key.slice(1), 10)] as const,
);

const credited = ({ name, probable }: StorySpeakerCreditFact) => probablyNamed(name, probable);

const guessNote = ({ name, probable }: StorySpeakerCreditFact) =>
  probable ? `, so write "probably ${name}"` : "";

const changeLine = ({ before, after }: StorySpeakerChange) =>
  before.name === after.name && !after.probable
    ? `- ${credited(before)} is now confirmed as ${after.name}, so drop "probably".`
    : `- The voice credited as ${credited(before)} is now ${credited(after)}${guessNote(after)}.`;

export const relabeledKeys = (cause: SpeakersRelabeledCause, { evidence, covered }: RelabelScope) =>
  pipe(
    Array.fromIterable(evidence.values()),
    Array.filter(
      (entry) =>
        covered(entry.gate) &&
        Array.some(
          sourcesEvidenceRefs([entry.provenance]),
          ({ kind, id }) => kind === cause.sourceRef.kind && id === cause.sourceRef.id,
        ),
    ),
    Array.map(({ key }) => key),
    Array.sort(KEY_ORDER),
  );

export const refreshCauseApplies = (cause: StoryWriteRefreshCause, scope: RelabelScope) =>
  Predicate.isString(cause) || Array.isNonEmptyReadonlyArray(relabeledKeys(cause, scope));

export const speakersRelabeledLines = (cause: SpeakersRelabeledCause, scope: RelabelScope) =>
  Array.match(relabeledKeys(cause, scope), {
    onEmpty: () => Array.empty<string>(),
    onNonEmpty: (keys) => [
      `Why this run: a refresh because voices were renamed in ${Array.join(keys, ", ")}. Revise each of your sentences that credits one of these voices and keep its citations. Leave person blocks alone, and change a block a person edited only with overridesHuman, one of those keys in contradictingEvidence and a why.`,
      ...Array.map(cause.changes, changeLine),
    ],
  });
