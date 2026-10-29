import type {
  BuildSourceOptions,
  BuiltSources,
  CanaryKey,
  CorpusPeople,
  MemberRole,
  UnitSize,
} from "#evals/stories/corpus/types";
import { Array, Duration, Option, pipe } from "effect";
import { DAY_MS } from "#evals/stories/corpus/compose";

const HOUR_MS = Duration.toMillis(Duration.hours(1));

export const MINUTE_MS = Duration.toMillis(Duration.minutes(1));

const SPEAKERS: Readonly<Record<UnitSize, readonly [number, number]>> = {
  tiny: [1, 2],
  small: [2, 3],
  medium: [3, 4],
  large: [4, 6],
};

const ENTITY_SHARE = 0.6;

const RESOURCE_SHARE = 0.4;

export const EMPTY_SOURCES: BuiltSources = {
  conversations: [],
  calls: [],
  dmSessions: [],
  agentChats: [],
  codingSessions: [],
  planted: [],
};

export const mergeSources = (left: BuiltSources, right: BuiltSources) => ({
  conversations: [...left.conversations, ...right.conversations],
  calls: [...left.calls, ...right.calls],
  dmSessions: [...left.dmSessions, ...right.dmSessions],
  agentChats: [...left.agentChats, ...right.agentChats],
  codingSessions: [...left.codingSessions, ...right.codingSessions],
  planted: [...left.planted, ...right.planted],
});

export const unitStartMs = ({ prng, startMs }: BuildSourceOptions, week: number) =>
  startMs +
  week * 7 * DAY_MS +
  prng.int(0, 4) * DAY_MS +
  prng.int(9, 15) * HOUR_MS +
  prng.int(0, 59) * MINUTE_MS;

export const unitId = (prefix: string, ordinal: number) =>
  `${prefix}-${String(ordinal).padStart(3, "0")}`;

export const allMemberIds = (people: CorpusPeople) => Array.map(people.members, ({ id }) => id);

interface CastOptions {
  readonly readerIds: ReadonlyArray<string>;
  readonly roles: ReadonlyArray<MemberRole>;
}

export const castOf = (options: BuildSourceOptions, { readerIds, roles }: CastOptions) => {
  const readers = Array.filter(options.people.members, ({ id }) => Array.contains(readerIds, id));
  const cast = Array.filter(readers, ({ role }) => Array.contains(roles, role));
  const chosen = Array.isNonEmptyReadonlyArray(cast) ? cast : readers;

  return Option.getOrThrowWith(
    Option.liftPredicate(chosen, Array.isNonEmptyArray),
    () => new Error(`No corpus members can take part in ${options.unit.voice.titles[0]}`),
  );
};

interface SpeakersOptions {
  readonly readerIds: ReadonlyArray<string>;
  readonly size: UnitSize;
}

export const speakersOf = (options: BuildSourceOptions, { readerIds, size }: SpeakersOptions) => {
  const cast = castOf(options, { readerIds, roles: options.unit.voice.cast });
  const count = options.prng.int(...SPEAKERS[size]);

  return pipe(
    options.prng.sample(cast, count),
    Option.liftPredicate(Array.isNonEmptyReadonlyArray),
    Option.getOrElse(() => Array.of(Array.headNonEmpty(cast))),
  );
};

export const keysOf = (options: BuildSourceOptions) => {
  const themed = options.unit.gold.role === "theme";

  const share = (keys: ReadonlyArray<string>, probability: number) =>
    themed ? Array.filter(keys, () => options.prng.chance(probability)) : keys;

  return {
    entityKeys: share(options.unit.voice.entityKeys, ENTITY_SHARE),
    resourceKeys: share(options.unit.voice.resourceKeys, RESOURCE_SHARE),
  };
};

export const plantedOf = (canary: Option.Option<CanaryKey>, unitKey: string) =>
  Option.toArray(Option.map(canary, (key) => ({ canary: key, unitKey })));
