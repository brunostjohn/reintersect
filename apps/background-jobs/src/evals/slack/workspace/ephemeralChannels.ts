import type { ActiveTeam, ChannelSpec, GenerationContext } from "#evals/slack/workspace/types";
import { Array } from "effect";
import { burstActivity, DAY_MS, isoDate, mixedActivity } from "#evals/slack/workspace/activity";
import { COMPANY_CIRCLE } from "#evals/slack/workspace/commonChannels";
import { CODENAMES, INCIDENT_SYMPTOMS, PROJECT_SUFFIXES } from "#evals/slack/workspace/names";
import {
  fillTemplate,
  labelOf,
  makeSpec,
  optionalText,
  pickMembers,
  repeat,
  uniqueIds,
} from "#evals/slack/workspace/specs";

const STANDING_PROJECT_MIN_MEMBERS = 25;

const STANDING_SUBCHANNELS: ReadonlyArray<string> = [
  "{c}-eng",
  "{c}-standup",
  "{c}-design",
  "{c}-feedback",
  "{c}-gtm",
];

const PROJECT_TEMPLATES: Array.NonEmptyReadonlyArray<string> = [
  "proj-{p}",
  "proj-{p}",
  "project-{p}",
  "launch-{p}",
  "rfc-{p}",
];

const UNPREFIXED_PROJECT_TEMPLATES: Array.NonEmptyReadonlyArray<string> = [
  "{p}-launch",
  "{p}-project",
  "{p}-rollout",
];

const INCIDENT_TEMPLATES: Array.NonEmptyReadonlyArray<string> = [
  "inc-{date}-{x}",
  "inc-{date}-{x}",
  "incident-{date}-{x}",
  "incident-{month}-{x}",
  "sev{n}-{x}",
  "outage-{t}",
  "war-room-{t}",
  "postmortem-{x}",
];

const UNPREFIXED_INCIDENT_TEMPLATES: Array.NonEmptyReadonlyArray<string> = [
  "{x}-incident",
  "{t}-outage-{date}",
];

const byPoolSize = (team: ActiveTeam) => Math.max(1, team.pool.length);

export const standingProjects = (context: GenerationContext, codenames: ReadonlyArray<string>) => {
  const { prng, org } = context;

  return Array.flatMap(codenames, (codename): ReadonlyArray<ChannelSpec> => {
    const owner = prng.weighted(org.teams, byPoolSize);
    const contributors = prng.sample(org.teams, prng.int(2, 3));
    const members = uniqueIds([
      ...pickMembers(context, { pool: owner.pool, share: 0.7, min: 3, noise: 3 }),
      ...Array.flatMap(contributors, (team) => prng.subset(team.pool, 0.35)),
    ]);
    const circle = `proj:${codename}`;

    if (members.length < STANDING_PROJECT_MIN_MEMBERS) return [];

    const main = makeSpec({
      name: `proj-${codename}`,
      kind: "standingProject",
      circle,
      home: true,
      members,
      purpose: optionalText(
        context,
        `Project ${labelOf(codename)}: the long-running cross-team effort`,
      ),
      activity: mixedActivity(context, { high: 1 }),
    });
    const subchannels = Array.map(
      Array.take(prng.shuffle(STANDING_SUBCHANNELS), prng.int(1, 3)),
      (template) =>
        makeSpec({
          name: fillTemplate(template, { c: codename }),
          kind: "standingProject",
          circle,
          members: pickMembers(context, { pool: members, share: 0.5, min: 3 }),
          activity: mixedActivity(context, { medium: 60, high: 40 }),
        }),
    );

    return [main, ...subchannels];
  });
};

interface ProjectSlugOptions {
  readonly owner: ActiveTeam;
  readonly codenames: ReadonlyArray<string>;
  readonly companyWide: boolean;
}

const projectSlug = (context: GenerationContext, options: ProjectSlugOptions) => {
  const { prng, org } = context;
  const roll = prng.float();
  const suffix = prng.pick(PROJECT_SUFFIXES);
  const codename = Array.match(options.codenames, {
    onEmpty: () => org.companySlug,
    onNonEmpty: (available) => prng.pick(available),
  });

  if (options.companyWide || (roll >= 0.5 && roll < 0.8)) return `${codename}-${suffix}`;
  if (roll < 0.5) return `${prng.pick(options.owner.entry.topics)}-${suffix}`;

  return `${prng.pick(options.owner.entry.stems)}-${suffix}`;
};

interface ProjectsOptions {
  readonly count: number;
  readonly reservedCodenames: ReadonlyArray<string>;
}

export const projects = (
  context: GenerationContext,
  { count, reservedCodenames }: ProjectsOptions,
) => {
  const codenames = Array.difference(CODENAMES, reservedCodenames);

  return repeat(count, () => {
    const { prng, org } = context;
    const owner = prng.weighted(org.teams, (team) => team.entry.weight * team.department.weight);
    const companyWide = prng.chance(0.08);
    const template = prng.chance(0.12)
      ? prng.pick(UNPREFIXED_PROJECT_TEMPLATES)
      : prng.pick(PROJECT_TEMPLATES);
    const slug = projectSlug(context, { owner, codenames, companyWide });
    const startDaysAgo = prng.int(0, 500);
    const activity = burstActivity(context, { startDaysAgo, durationDays: prng.int(7, 120) });
    const quietForDays = (context.nowMs - (activity.newestMessageAtMs ?? 0)) / DAY_MS;
    const contributor = prng.pick(org.teams);

    return makeSpec({
      name: fillTemplate(companyWide ? "launch-{p}" : template, { p: slug }),
      kind: "project",
      circle: companyWide ? COMPANY_CIRCLE : owner.circle,
      members: companyWide
        ? prng.subset(org.humans, 0.45 + prng.float() * 0.25)
        : uniqueIds([
            ...pickMembers(context, {
              pool: prng.sample(owner.pool, prng.int(3, 12)),
              share: 1,
              noise: 1,
            }),
            ...prng.sample(contributor.pool, prng.int(1, 4)),
          ]),
      purpose: optionalText(context, `Working space for ${labelOf(slug)}`),
      isArchived: quietForDays > 30 && prng.chance(0.5),
      activity,
    });
  });
};

export const incidents = (context: GenerationContext, count: number) =>
  repeat(count, () => {
    const { prng, org, windowDays } = context;
    const technical = Array.filter(org.teams, (team) => team.department.technical);
    const owner = Array.match(technical, {
      onEmpty: () => prng.pick(org.teams),
      onNonEmpty: (teams) => prng.weighted(teams, byPoolSize),
    });
    const startDaysAgo = prng.chance(0.3) ? prng.int(0, windowDays) : prng.int(windowDays, 700);
    const date = isoDate(context, startDaysAgo);
    const topic = prng.pick(owner.entry.topics);
    const subject = `${topic}-${prng.pick(INCIDENT_SYMPTOMS)}`;
    const template = prng.chance(0.08)
      ? prng.pick(UNPREFIXED_INCIDENT_TEMPLATES)
      : prng.pick(INCIDENT_TEMPLATES);
    const activity = burstActivity(context, { startDaysAgo, durationDays: prng.int(1, 10) });
    const quietForDays = (context.nowMs - (activity.newestMessageAtMs ?? 0)) / DAY_MS;

    return makeSpec({
      name: fillTemplate(template, {
        date,
        month: date.slice(0, 7),
        n: String(prng.int(1, 3)),
        t: topic,
        x: subject,
      }),
      kind: "incident",
      circle: owner.circle,
      members: pickMembers(context, {
        pool: prng.sample(owner.pool, prng.int(3, 8)),
        share: 1,
        noise: 3,
        botChance: 0.3,
      }),
      purpose: optionalText(context, `Incident: ${labelOf(subject)}`),
      isPrivate: prng.chance(0.15),
      isArchived: quietForDays > 14 && prng.chance(0.5),
      activity,
    });
  });
