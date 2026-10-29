import type { CascadeUnit } from "#stories/assign/types";
import type { CreationFromOptions, StoryCreationCandidate, StoryUnitMeta } from "./types.ts";
import { Array, HashMap, Option, Order, pipe, Record, String } from "effect";
import { EMOJI_GRAPHEME } from "#voice/rules";
import { candidateClusters } from "./communities.ts";

export const STORY_STRONG_THEME_CONFIDENCE = 0.85;

export const STORY_LARGE_UNIT_REPLIES = 150;

const STRONG_THEME_MIN_UNITS = 2;

const GRAPHEMES = new Intl.Segmenter("en", { granularity: "grapheme" });

const byRepresentative = Order.combineAll([
  Order.mapInput(
    Order.reverse(Order.number),
    (candidate: StoryCreationCandidate) => candidate.units.length,
  ),
  Order.mapInput(
    Order.reverse(Order.number),
    (candidate: StoryCreationCandidate) => candidate.confidence,
  ),
  Order.mapInput(Order.string, (candidate: StoryCreationCandidate) => candidate.title),
  Order.mapInput(
    Order.string,
    (candidate: StoryCreationCandidate) => Array.headNonEmpty(candidate.units).unitKey,
  ),
]);

export const creationTitleKey = (title: string) =>
  pipe(
    Array.fromIterable(GRAPHEMES.segment(title.trim())),
    Array.dropWhile(
      ({ segment }) => EMOJI_GRAPHEME.test(segment) || String.isEmpty(String.trim(segment)),
    ),
    Array.map(({ segment }) => segment),
    Array.join(""),
    (text) => text.trim().toLowerCase().replace(/\s+/g, " "),
  );

export const mergeCreationGroup = (
  group: Array.NonEmptyReadonlyArray<StoryCreationCandidate>,
): StoryCreationCandidate => {
  const [representative, ...rest] = Array.sort(group, byRepresentative);

  return {
    ...representative,
    units: Array.dedupeWith(
      Array.appendAll(
        representative.units,
        Array.flatMap(rest, ({ units }) => units),
      ),
      (left: CascadeUnit, right: CascadeUnit) => left.unitKey === right.unitKey,
    ),
  };
};

export const mergeCreations = (candidates: ReadonlyArray<StoryCreationCandidate>) =>
  Array.map(
    Record.values(Array.groupBy(candidates, ({ title }) => creationTitleKey(title))),
    mergeCreationGroup,
  );

const carriesWeight = ({ hasDecision, replyCount }: StoryUnitMeta) =>
  hasDecision || replyCount >= STORY_LARGE_UNIT_REPLIES;

const isStrongTheme = (confidence: number, members: ReadonlyArray<StoryUnitMeta>) =>
  confidence >= STORY_STRONG_THEME_CONFIDENCE || Array.some(members, carriesWeight);

const holdsStrongTheme = (members: ReadonlyArray<StoryUnitMeta>) =>
  members.length >= STRONG_THEME_MIN_UNITS || Array.some(members, ({ hasDecision }) => hasDecision);

export const creationFrom = ({ meta, title, emoji, confidence, units }: CreationFromOptions) =>
  pipe(
    Option.liftPredicate(units, Array.isNonEmptyReadonlyArray),
    Option.filter((members) => {
      const keys = Array.map(members, ({ unitKey }) => unitKey);
      const metas = Array.filterMap(keys, (unitKey) => HashMap.get(meta, unitKey));

      return (
        Array.isNonEmptyReadonlyArray(candidateClusters([keys], meta)) ||
        (isStrongTheme(confidence, metas) && holdsStrongTheme(metas))
      );
    }),
    Option.map((members): StoryCreationCandidate => ({ title, emoji, confidence, units: members })),
  );
