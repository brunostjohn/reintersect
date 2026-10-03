import type {
  ActiveTeam,
  ChannelSpec,
  GenerationContext,
  PosterProfile,
} from "#evals/slack/workspace/types";
import { Array, HashSet, Order } from "effect";

const PEOPLE_POSTERS: PosterProfile = { _tag: "people" };

export const uniqueIds = (ids: Iterable<string>) =>
  Array.sort(HashSet.fromIterable(ids), Order.string);

interface MemberOptions {
  readonly pool: ReadonlyArray<string>;
  readonly share: number;
  readonly min?: number;
  readonly noise?: number;
  readonly botChance?: number;
}

export const pickMembers = (context: GenerationContext, options: MemberOptions) => {
  const { prng, org } = context;
  const minimum = Math.min(options.min ?? 1, options.pool.length);
  const chosen = prng.subset(options.pool, options.share);
  const topped =
    chosen.length >= minimum ? chosen : [...chosen, ...prng.sample(options.pool, minimum)];
  const noise = Array.match(org.humans, {
    onEmpty: () => [],
    onNonEmpty: (humans) => repeat(prng.int(0, options.noise ?? 0), () => prng.pick(humans)),
  });
  const humanMembers = uniqueIds([...topped, ...noise]);
  const isActive = (id: string) => !HashSet.has(org.deleted, id);
  const activeFallback = Array.some(humanMembers, isActive)
    ? []
    : Array.match(Array.filter(options.pool, isActive), {
        onEmpty: () => [],
        onNonEmpty: (active) => [prng.pick(active)],
      });
  const bots = Array.match(org.bots, {
    onEmpty: () => [],
    onNonEmpty: (botIds) => (prng.chance(options.botChance ?? 0) ? [prng.pick(botIds)] : []),
  });

  return uniqueIds([...humanMembers, ...activeFallback, ...bots]);
};

export const fillTemplate = (template: string, values: Readonly<Record<string, string>>) =>
  template.replace(/\{(\w+)\}/g, (placeholder, key: string) => values[key] ?? placeholder);

const camelize = (name: string) =>
  name.replace(/-([a-z0-9])/g, (_match, letter: string) => letter.toUpperCase());

export const maybeCamel = (context: GenerationContext, name: string) =>
  context.prng.chance(0.03) ? camelize(name) : name;

export const labelOf = (slug: string) => slug.replace(/-/g, " ");

export const optionalText = (context: GenerationContext, text: string) =>
  context.prng.chance(0.4) ? "" : text;

type SpecDefaults =
  | "topic"
  | "purpose"
  | "home"
  | "isPrivate"
  | "isArchived"
  | "isGeneral"
  | "posters";

type SpecInput = Omit<ChannelSpec, SpecDefaults> & Partial<Pick<ChannelSpec, SpecDefaults>>;

export const makeSpec = (input: SpecInput): ChannelSpec => ({
  topic: "",
  purpose: "",
  home: false,
  isPrivate: false,
  isArchived: false,
  isGeneral: false,
  posters: PEOPLE_POSTERS,
  ...input,
});

export const repeat = <A>(count: number, make: (index: number) => A): ReadonlyArray<A> =>
  count < 1 ? [] : Array.makeBy(count, make);

const weightOf = (team: ActiveTeam) => team.entry.weight * team.department.weight;

export const ownerFrom = (context: GenerationContext, teams: ReadonlyArray<ActiveTeam>) =>
  Array.match(teams, {
    onEmpty: () => context.prng.weighted(context.org.teams, weightOf),
    onNonEmpty: (candidates) => context.prng.weighted(candidates, weightOf),
  });

export const activeIn = (context: GenerationContext, pool: ReadonlyArray<string>) =>
  Array.filter(pool, (id) => !HashSet.has(context.org.deleted, id));
