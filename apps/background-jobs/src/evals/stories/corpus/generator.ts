import type {
  DecoySpec,
  GenerateStoriesCorpusOptions,
  PlannedUnit,
  StoriesCorpus,
  ThemeSpec,
} from "#evals/stories/corpus/types";
import { Array, HashMap, Option } from "effect";
import { canariesOf } from "#evals/stories/corpus/canaries";
import { DAY_MS } from "#evals/stories/corpus/compose";
import { DECOY_SPECS } from "#evals/stories/corpus/decoys";
import { goldOf } from "#evals/stories/corpus/gold";
import { linkSources } from "#evals/stories/corpus/links";
import { buildPeople, STORIES_ORGANIZATION_ID } from "#evals/stories/corpus/people";
import { createPrng } from "#evals/stories/corpus/prng";
import { EMPTY_SOURCES, mergeSources } from "#evals/stories/corpus/sourceParts";
import { buildSource } from "#evals/stories/corpus/sources";
import { THEME_SPECS } from "#evals/stories/corpus/themes/index";
import { corpusStoryUnits } from "#evals/stories/corpus/units";

export const STORIES_CORPUS_VERSION = "2026-10-28.1";

export const STORIES_START_MS = Date.UTC(2026, 6, 6);

export const STORIES_WEEKS = 12;

export const STORIES_NOW_MS = STORIES_START_MS + STORIES_WEEKS * 7 * DAY_MS;

export const STORIES_DEFAULT_SEEDS: Array.NonEmptyReadonlyArray<number> = [1, 2, 3];

const LINK_STREAM = 0x11_4e;

const stageOf = (weeks: Array.NonEmptyReadonlyArray<number>, week: number) => {
  const first = Math.min(...weeks);
  const span = Math.max(...weeks) - first;
  const progress = span === 0 ? 0 : (week - first) / span;

  if (progress < 1 / 3) return "early";
  if (progress < 2 / 3) return "middle";

  return "late";
};

const themeUnits = (theme: ThemeSpec) => {
  const weeks = Array.map(theme.plan, ({ week }) => week);

  return Array.map(
    theme.plan,
    (plan): PlannedUnit => ({
      voice: theme,
      gold: { themeId: Option.some(theme.id), role: "theme" },
      plan,
      stage: stageOf(weeks, plan.week),
    }),
  );
};

const decoyUnits = (decoy: DecoySpec) =>
  Array.map(
    decoy.plan,
    (plan): PlannedUnit => ({
      voice: decoy,
      gold: { themeId: Option.none(), role: decoy.role },
      plan,
      stage: "early",
    }),
  );

export const PLANNED_UNITS = [
  ...Array.flatMap(THEME_SPECS, themeUnits),
  ...Array.flatMap(DECOY_SPECS, decoyUnits),
];

export const generateStoriesCorpus = ({ seed }: GenerateStoriesCorpusOptions): StoriesCorpus => {
  const prng = createPrng(seed);
  const people = buildPeople(prng);
  const order = prng.shuffle(PLANNED_UNITS);

  const built = Array.reduce(
    Array.map(order, (unit, index) =>
      buildSource({ prng, people, startMs: STORIES_START_MS, unit, ordinal: index + 1 }),
    ),
    EMPTY_SOURCES,
    mergeSources,
  );
  const { planted, ...unlinked } = built;
  const units = corpusStoryUnits({
    organizationId: STORIES_ORGANIZATION_ID,
    ...people,
    ...unlinked,
  });
  const rooms = HashMap.fromIterable(
    Array.map(units, ({ draft }) => [draft.sourceKey, draft.roomKey] as const),
  );
  const sources = linkSources({
    prng: createPrng(seed, LINK_STREAM),
    sources: unlinked,
    roomOf: (unitKey) => HashMap.get(rooms, unitKey),
  });
  const gold = goldOf({ themes: THEME_SPECS, sources, units });
  const goldByKey = HashMap.fromIterable(
    Array.map(gold.units, (unit) => [unit.unitKey, unit] as const),
  );

  return {
    version: STORIES_CORPUS_VERSION,
    seed,
    organizationId: STORIES_ORGANIZATION_ID,
    startMs: STORIES_START_MS,
    nowMs: STORIES_NOW_MS,
    ...people,
    ...sources,
    themes: gold.themes,
    units: gold.units,
    canaries: canariesOf(
      Array.filterMap(planted, ({ canary, unitKey }) =>
        Option.map(HashMap.get(goldByKey, unitKey), (unit) => ({ canary, unit })),
      ),
    ),
  };
};
