import type { ChannelSpec, GenerationContext, OfficeEntry } from "#evals/slack/workspace/types";
import { Array } from "effect";
import { mixedActivity } from "#evals/slack/workspace/activity";
import {
  COMPANY_WIDE_NAMES,
  GENERAL_SOCIAL_NAMES,
  SOCIAL_TOPICS,
} from "#evals/slack/workspace/names";
import {
  fillTemplate,
  labelOf,
  makeSpec,
  optionalText,
  pickMembers,
  repeat,
  uniqueIds,
} from "#evals/slack/workspace/specs";

export const COMPANY_CIRCLE = "company";

export const SOCIAL_GENERAL_CIRCLE = "social:general";

const IMPORTANT_COMPANY_NAMES: ReadonlyArray<string> = ["announcements", "all-hands"];

const SOCIAL_TOPIC_TEMPLATES: Array.NonEmptyReadonlyArray<string> = [
  "{t}",
  "{t}",
  "fun-{t}",
  "social-{t}",
  "{t}-club",
  "{t}-lovers",
];

const OFFICE_HOME: Array.NonEmptyReadonlyArray<string> = [
  "loc-{c}",
  "{c}-office",
  "office-{c}",
  "{c}",
];

const OFFICE_EXTRAS: ReadonlyArray<string> = [
  "{c}-social",
  "{c}-lunch",
  "{c}-announcements",
  "{c}-parking",
  "{c}-events",
];

const generalName = (context: GenerationContext) =>
  context.prng.chance(0.85)
    ? "general"
    : context.prng.pick(["everyone", "company", `all-${context.org.companySlug}`] as const);

interface CompanyChannelsOptions {
  readonly companyWide: number;
  readonly includeGeneral: boolean;
}

export const companyChannels = (
  context: GenerationContext,
  { companyWide, includeGeneral }: CompanyChannelsOptions,
) => {
  const { prng, org } = context;
  const general = makeSpec({
    name: generalName(context),
    kind: "general",
    circle: COMPANY_CIRCLE,
    home: true,
    isGeneral: true,
    members: uniqueIds([...prng.subset(org.humans, 0.97), ...prng.subset(org.bots, 0.5)]),
    purpose: optionalText(context, "Company-wide announcements and work-based matters"),
    activity: mixedActivity(context, { high: 1 }),
  });
  const wide = Array.map(Array.take(prng.shuffle(COMPANY_WIDE_NAMES), companyWide), (name) =>
    makeSpec({
      name,
      kind: "company",
      circle: COMPANY_CIRCLE,
      home: IMPORTANT_COMPANY_NAMES.includes(name),
      members: prng.subset(org.humans, 0.7 + prng.float() * 0.25),
      purpose: optionalText(context, `Company-wide ${labelOf(name)}`),
      activity: mixedActivity(context, { medium: 50, high: 50 }),
    }),
  );

  return includeGeneral ? [general, ...wide] : wide;
};

interface SocialChannelsOptions {
  readonly general: number;
  readonly topics: number;
}

export const socialChannels = (
  context: GenerationContext,
  { general, topics }: SocialChannelsOptions,
): ReadonlyArray<ChannelSpec> => {
  const { prng, org } = context;
  const [random, ...others] = GENERAL_SOCIAL_NAMES;
  const generalNames = [random, ...Array.take(prng.shuffle(others), general - 1)];

  const generalSpecs = Array.map(generalNames, (name) =>
    makeSpec({
      name,
      kind: "socialGeneral",
      circle: SOCIAL_GENERAL_CIRCLE,
      members: prng.subset(
        org.humans,
        name === random ? 0.6 + prng.float() * 0.3 : 0.15 + prng.float() * 0.35,
      ),
      purpose: optionalText(context, "Non-work banter and water cooler conversation"),
      activity: mixedActivity(
        context,
        name === random ? { medium: 40, high: 60 } : { dead: 10, low: 30, medium: 40, high: 20 },
      ),
    }),
  );
  const topicSpecs = repeat(topics, () => {
    const topic = prng.pick(SOCIAL_TOPICS);

    return makeSpec({
      name: fillTemplate(prng.pick(SOCIAL_TOPIC_TEMPLATES), { t: topic }),
      kind: "socialTopic",
      circle: `social:${topic}`,
      members: pickMembers(context, { pool: org.humans, share: 0.02 + prng.float() * 0.1, min: 3 }),
      purpose: optionalText(context, `All things ${labelOf(topic)}`),
      activity: mixedActivity(context, { dead: 15, low: 40, medium: 35, high: 10 }),
    });
  });

  return [...generalSpecs, ...topicSpecs];
};

interface OfficeChannelsOptions {
  readonly office: OfficeEntry;
  readonly count: number;
}

export const officeChannels = (
  context: GenerationContext,
  { office, count }: OfficeChannelsOptions,
) => {
  const { prng, org } = context;
  const pool = org.officePools[office.slug] ?? [];
  const templates = [prng.pick(OFFICE_HOME), ...Array.take(prng.shuffle(OFFICE_EXTRAS), count - 1)];

  return Array.map(templates, (template) =>
    makeSpec({
      name: fillTemplate(template, { c: prng.pick(office.stems) }),
      kind: "location",
      circle: `loc:${office.slug}`,
      members: pickMembers(context, { pool, share: 0.6 + prng.float() * 0.3, noise: 2 }),
      purpose: optionalText(context, `For everyone in ${labelOf(office.slug)}`),
      activity: mixedActivity(context, { dead: 10, low: 30, medium: 45, high: 15 }),
    }),
  );
};
