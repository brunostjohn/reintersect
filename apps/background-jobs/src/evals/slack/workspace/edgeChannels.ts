import type { ChannelSpec, GenerationContext } from "#evals/slack/workspace/types";
import { Array, Option, Order, pipe } from "effect";
import {
  dormantActivity,
  mixedActivity,
  NEVER_ACTIVE,
  steadyActivity,
} from "#evals/slack/workspace/activity";
import { SOCIAL_GENERAL_CIRCLE } from "#evals/slack/workspace/commonChannels";
import {
  AMBIGUOUS_NAMES,
  EMPTY_NAMES,
  LEGACY_NAMES,
  PARTNER_PREFIXES,
  PARTNER_SUFFIXES,
} from "#evals/slack/workspace/names";
import {
  fillTemplate,
  labelOf,
  makeSpec,
  optionalText,
  ownerFrom,
  pickMembers,
  repeat,
  uniqueIds,
} from "#evals/slack/workspace/specs";

const ACCOUNT_OWNER_PRIORITY: ReadonlyArray<string> = [
  "csm",
  "enterprise",
  "support",
  "solutions",
  "emea",
  "na",
  "apac",
  "implementation",
  "sdr",
];

const SLACK_CONNECT_TEMPLATES: Array.NonEmptyReadonlyArray<string> = [
  "ext-{o}",
  "ext-{o}",
  "shared-{o}",
  "{o}-shared",
  "{c}-{o}",
  "{o}-x-{c}",
  "ext-{o}-support",
];

const DORMANT_TEMPLATES: Array.NonEmptyReadonlyArray<string> = [
  "{s}-{t}",
  "{t}-{s}",
  "{t}-wg",
  "{s}-{t}-sync",
];

const LEGACY_TEMPLATES: Array.NonEmptyReadonlyArray<string> = [
  "{s}-legacy",
  "{s}-old",
  "old-{s}",
  "{s}-v1",
  "{t}-2022",
  "{t}-2023",
  "old-{t}",
  "{t}-deprecated",
];

const deletedIds = (context: GenerationContext) => Array.sort(context.org.deleted, Order.string);

export const slackConnect = (context: GenerationContext, count: number) => {
  const { prng, org } = context;
  const owner = pipe(
    Array.findFirst(ACCOUNT_OWNER_PRIORITY, (slug) =>
      Array.some(org.teams, (team) => team.entry.slug === slug),
    ),
    Option.flatMap((slug) => Array.findFirst(org.teams, (team) => team.entry.slug === slug)),
    Option.getOrElse(() => ownerFrom(context, [])),
  );
  const helpers = Array.filter(
    org.teams,
    (team) => team.department.customerFacing && team !== owner,
  );
  const partners = repeat(Math.max(1, Math.ceil(count * 0.75)), (index) => ({
    index,
    slug: `${prng.pick(PARTNER_PREFIXES)}${prng.pick(PARTNER_SUFFIXES)}`,
  }));

  return repeat(count, (index): ChannelSpec => {
    const partner = Array.unsafeGet(
      partners,
      index < partners.length ? index : prng.int(0, partners.length - 1),
    );
    const helper = Array.take(prng.shuffle(helpers), 1);
    const externals = repeat(
      prng.int(2, 8),
      (person) => `W${String(partner.index).padStart(4, "0")}${String(person).padStart(3, "0")}`,
    );

    return makeSpec({
      name: fillTemplate(prng.pick(SLACK_CONNECT_TEMPLATES), {
        o: partner.slug,
        c: org.companySlug,
      }),
      kind: "slackConnect",
      circle: owner.circle,
      members: uniqueIds([
        ...pickMembers(context, { pool: prng.sample(owner.pool, prng.int(2, 6)), share: 1 }),
        ...Array.flatMap(helper, (team) => prng.sample(team.pool, prng.int(0, 2))),
        ...externals,
      ]),
      purpose: optionalText(context, `Shared channel with ${labelOf(partner.slug)}`),
      isPrivate: prng.chance(0.2),
      activity: mixedActivity(context, { dead: 25, low: 35, medium: 40 }),
    });
  });
};

export const legacyChannels = (context: GenerationContext, count: number) =>
  repeat(count, () => {
    const { prng, org } = context;
    const owner = ownerFrom(context, org.teams);
    const template = prng.chance(0.4) ? prng.pick(LEGACY_NAMES) : prng.pick(LEGACY_TEMPLATES);

    return makeSpec({
      name: fillTemplate(template, {
        s: prng.pick(owner.entry.stems),
        t: prng.pick(owner.entry.topics),
      }),
      kind: "legacy",
      circle: owner.circle,
      members: uniqueIds([
        ...pickMembers(context, { pool: prng.sample(owner.pool, prng.int(2, 10)), share: 1 }),
        ...prng.sample(deletedIds(context), prng.int(0, 3)),
      ]),
      isArchived: prng.chance(0.5),
      activity: steadyActivity(context, "dead"),
    });
  });

const ambiguousOwner = (context: GenerationContext) => {
  const { prng, org } = context;
  const roll = prng.float();
  const team = ownerFrom(context, org.teams);
  const department = Array.findFirst(org.departments, (candidate) =>
    candidate.teams.includes(team),
  );

  if (roll < 0.5 || Option.isNone(department)) {
    return {
      circle: team.circle,
      members: pickMembers(context, { pool: team.pool, share: 0.3 + prng.float() * 0.4, min: 2 }),
    };
  }

  if (roll < 0.8) {
    return {
      circle: SOCIAL_GENERAL_CIRCLE,
      members: pickMembers(context, {
        pool: org.humans,
        share: 0.03 + prng.float() * 0.07,
        min: 3,
      }),
    };
  }

  return {
    circle: `dept:${department.value.entry.slug}`,
    members: pickMembers(context, { pool: department.value.pool, share: 0.3, min: 2 }),
  };
};

export const ambiguousChannels = (context: GenerationContext, count: number) =>
  repeat(count, () =>
    makeSpec({
      name: context.prng.pick(AMBIGUOUS_NAMES),
      kind: "ambiguous",
      ...ambiguousOwner(context),
      activity: mixedActivity(context, { dead: 40, low: 40, medium: 20 }),
    }),
  );

export const emptyChannels = (context: GenerationContext, count: number) =>
  repeat(count, () => {
    const { prng, org } = context;
    const abandoned = prng.chance(0.5);

    return makeSpec({
      name: prng.pick(EMPTY_NAMES),
      kind: "empty",
      circle: ownerFrom(context, org.teams).circle,
      members: abandoned ? prng.sample(deletedIds(context), prng.int(1, 3)) : [],
      activity: abandoned ? steadyActivity(context, "dead") : NEVER_ACTIVE,
    });
  });

export const dormantChannels = (context: GenerationContext, count: number) =>
  repeat(count, () => {
    const { prng, org } = context;
    const owner = ownerFrom(context, org.teams);
    const topic = prng.pick(owner.entry.topics);

    return makeSpec({
      name: fillTemplate(prng.pick(DORMANT_TEMPLATES), {
        s: prng.pick(owner.entry.stems),
        t: topic,
      }),
      kind: "dormant",
      circle: owner.circle,
      members: pickMembers(context, {
        pool: owner.pool,
        share: 0.2 + prng.float() * 0.4,
        min: 2,
        noise: 1,
      }),
      purpose: optionalText(context, `Discussion of ${labelOf(topic)}`),
      activity: dormantActivity(context),
    });
  });
