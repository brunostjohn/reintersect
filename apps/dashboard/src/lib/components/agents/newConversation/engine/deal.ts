import type { StarterMemory } from "./memory.ts";
import type { DealtStarter, Starter, StarterEntities, StarterPick } from "./types.ts";
import { Array, Option } from "effect";
import { isStarterDismissed, isStarterRetired } from "./memory.ts";
import { fnv1a32, makeStarterSeed, mulberry32, seededShuffle } from "./seededRandom.ts";

export const STARTER_DEAL_SIZE = 3;
export const STARTER_MIN_CATEGORIES = 3;

export interface DealStartersOptions {
  readonly pool: ReadonlyArray<Starter>;
  readonly entities: StarterEntities;
  readonly memory: StarterMemory;
  readonly memberId: string;
  readonly today: string;
  readonly now: number;
}

interface RenderedStarter {
  readonly starter: Starter;
  readonly text: string;
}

const selectGreedy = (
  remaining: ReadonlyArray<RenderedStarter>,
  chosen: ReadonlyArray<RenderedStarter>,
): ReadonlyArray<RenderedStarter> => {
  if (chosen.length >= STARTER_DEAL_SIZE) return chosen;

  const represented = new Set(Array.map(chosen, ({ starter }) => starter.category));
  const preferred =
    represented.size < STARTER_MIN_CATEGORIES
      ? Array.findFirst(remaining, ({ starter }) => !represented.has(starter.category))
      : Option.none<RenderedStarter>();

  return Option.match(
    Option.orElse(preferred, () => Array.head(remaining)),
    {
      onNone: () => chosen,
      onSome: (next) =>
        selectGreedy(
          Array.filter(remaining, (candidate) => candidate !== next),
          Array.append(chosen, next),
        ),
    },
  );
};

export const dealStarters = ({
  pool,
  entities,
  memory,
  memberId,
  today,
  now,
}: DealStartersOptions): ReadonlyArray<DealtStarter> => {
  const seed = makeStarterSeed({ memberId, dateKey: today, shuffleCount: memory.shuffleCount });
  const rng = mulberry32(fnv1a32(seed));
  const pickFor = (key: string): StarterPick => {
    const starterRng = mulberry32(fnv1a32(`${seed}::${key}`));

    return (items) => Array.get(items, Math.floor(starterRng() * items.length));
  };

  const rendered = Array.filterMap(pool, (starter) =>
    isStarterDismissed(memory, starter.key) || isStarterRetired({ memory, key: starter.key, now })
      ? Option.none()
      : Option.map(starter.text(entities, pickFor(starter.key)), (text) => ({ starter, text })),
  );
  const excludedKeys = new Set([
    ...memory.previousDayKeys,
    ...(memory.shuffleCount > 0 ? memory.dealtKeys : []),
  ]);
  const [generic, entityFilled] = Array.partition(
    seededShuffle(rendered, rng),
    ({ starter }) => starter.entityFilled,
  );
  const [held, fresh] = Array.partition(
    [...entityFilled, ...generic],
    ({ starter }) => !excludedKeys.has(starter.key),
  );
  const candidates = fresh.length >= STARTER_DEAL_SIZE ? fresh : [...fresh, ...held];

  return Array.map(selectGreedy(candidates, []), ({ starter, text }, position) => ({
    key: starter.key,
    title: starter.title,
    category: starter.category,
    text,
    position,
  }));
};
