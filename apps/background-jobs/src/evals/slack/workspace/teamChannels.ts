import type {
  ActiveTeam,
  ChannelSpec,
  GenerationContext,
  RoleProfile,
} from "#evals/slack/workspace/types";
import { Array, Option } from "effect";
import { mixedActivity, steadyActivity } from "#evals/slack/workspace/activity";
import {
  fillTemplate,
  labelOf,
  makeSpec,
  maybeCamel,
  optionalText,
  pickMembers,
  repeat,
  uniqueIds,
} from "#evals/slack/workspace/specs";

type TeamRole =
  | "standup"
  | "help"
  | "oncall"
  | "leads"
  | "planning"
  | "social"
  | "hiring"
  | "reviews";

type TeamSlot =
  | { readonly _tag: "role"; readonly role: TeamRole }
  | { readonly _tag: "topic"; readonly topic: string; readonly qualifier: string };

const TEAM_ROLES: Readonly<Record<TeamRole, RoleProfile>> = {
  standup: {
    templates: ["{s}-standup", "standup-{s}", "{s}-daily", "{d}-{b}-standup"],
    share: 0.7,
    noise: 0,
    isPrivate: false,
    purpose: "Async daily standup for {l}",
  },
  help: {
    templates: ["{s}-help", "ask-{s}", "help-{s}", "{s}-questions"],
    share: 0.5,
    noise: 6,
    isPrivate: false,
    purpose: "Questions for the {l} team",
  },
  oncall: {
    templates: ["{s}-oncall", "oncall-{s}", "{s}-on-call"],
    share: 0.4,
    noise: 1,
    isPrivate: false,
    purpose: "On-call handoffs for {l}",
  },
  leads: {
    templates: ["{s}-leads", "{s}-leadership", "{s}-managers"],
    share: 0.15,
    noise: 0,
    isPrivate: true,
    purpose: "{l} leads",
  },
  planning: {
    templates: ["{s}-planning", "{s}-roadmap", "{s}-sprint"],
    share: 0.5,
    noise: 1,
    isPrivate: false,
    purpose: "Planning and priorities for {l}",
  },
  social: {
    templates: ["{s}-social", "{s}-random", "{s}-fun"],
    share: 0.6,
    noise: 1,
    isPrivate: false,
    purpose: "Off-topic chat for the {l} team",
  },
  hiring: {
    templates: ["{s}-hiring", "hiring-{s}"],
    share: 0.2,
    noise: 1,
    isPrivate: true,
    purpose: "Hiring for {l}",
  },
  reviews: {
    templates: ["{s}-reviews", "{s}-crit", "{s}-review"],
    share: 0.5,
    noise: 0,
    isPrivate: false,
    purpose: "Reviews for {l}",
  },
};

const TECHNICAL_ROLES: ReadonlyArray<TeamRole> = [
  "standup",
  "help",
  "oncall",
  "planning",
  "leads",
  "social",
  "reviews",
  "hiring",
];

const BUSINESS_ROLES: ReadonlyArray<TeamRole> = [
  "standup",
  "help",
  "planning",
  "leads",
  "social",
  "hiring",
  "reviews",
];

const TEAM_HOME: Array.NonEmptyReadonlyArray<string> = [
  "team-{s}",
  "{s}",
  "{s}",
  "{s}-team",
  "squad-{s}",
];

const TOPIC_TEMPLATES: Array.NonEmptyReadonlyArray<string> = [
  "{s}-{t}",
  "{s}-{t}",
  "{t}",
  "{t}-{s}",
  "{d}-{t}",
];

const QUALIFIERS: Array.NonEmptyReadonlyArray<string> = [
  "sync",
  "triage",
  "docs",
  "internal",
  "eu",
  "us",
  "v2",
  "wg",
  "guild",
  "core",
];

const teamSlots = (team: ActiveTeam, count: number) => {
  const roles = team.department.technical ? TECHNICAL_ROLES : BUSINESS_ROLES;
  const { topics } = team.entry;
  const interleaved = Array.getSomes(
    Array.flatMap(
      repeat(Math.max(roles.length, topics.length), (index) => index),
      (index) => [
        Option.map(Array.get(roles, index), (role): TeamSlot => ({ _tag: "role", role })),
        Option.map(
          Array.get(topics, index),
          (topic): TeamSlot => ({ _tag: "topic", topic, qualifier: "" }),
        ),
      ],
    ),
  );
  const qualified = repeat(
    count,
    (index): TeamSlot => ({
      _tag: "topic",
      topic: Array.unsafeGet(topics, index % topics.length),
      qualifier: Array.unsafeGet(QUALIFIERS, Math.floor(index / topics.length) % QUALIFIERS.length),
    }),
  );

  return Array.take([...interleaved, ...qualified], count);
};

interface SlotOptions {
  readonly team: ActiveTeam;
  readonly slot: TeamSlot;
}

const slotSpec = (context: GenerationContext, { team, slot }: SlotOptions): ChannelSpec => {
  const { prng } = context;
  const values = {
    s: prng.pick(team.entry.stems),
    b: Option.getOrElse(
      Array.findFirst(team.entry.stems, (stem) => !stem.includes("-")),
      () => team.entry.slug,
    ),
    d: prng.pick(team.department.stems),
    l: labelOf(team.entry.slug),
  };
  const state = prng.float();
  const isArchived = state < 0.04;
  const activity =
    state < 0.14
      ? steadyActivity(context, "dead")
      : mixedActivity(context, { low: 25, medium: 50, high: 25 });

  if (slot._tag === "topic") {
    const base = fillTemplate(prng.pick(TOPIC_TEMPLATES), { ...values, t: slot.topic });

    return makeSpec({
      name: maybeCamel(context, slot.qualifier === "" ? base : `${base}-${slot.qualifier}`),
      kind: "team",
      circle: team.circle,
      members: pickMembers(context, {
        pool: team.pool,
        share: 0.2 + prng.float() * 0.5,
        min: 2,
        noise: 2,
        botChance: 0.1,
      }),
      purpose: optionalText(context, `Discussion of ${labelOf(slot.topic)}`),
      isArchived,
      activity,
    });
  }

  const profile = TEAM_ROLES[slot.role];
  const members = pickMembers(context, {
    pool: team.pool,
    share: profile.share,
    min: 2,
    noise: profile.noise,
  });

  return makeSpec({
    name: maybeCamel(context, fillTemplate(prng.pick(profile.templates), values)),
    kind: "team",
    circle: team.circle,
    members: profile.isPrivate ? uniqueIds([...members, ...team.managers]) : members,
    purpose: optionalText(context, fillTemplate(profile.purpose, values)),
    isPrivate: profile.isPrivate,
    isArchived,
    activity,
  });
};

interface TeamChannelsOptions {
  readonly team: ActiveTeam;
  readonly count: number;
}

export const teamChannels = (context: GenerationContext, { team, count }: TeamChannelsOptions) => {
  const { prng } = context;
  const label = labelOf(team.entry.slug);
  const home = makeSpec({
    name: maybeCamel(
      context,
      fillTemplate(prng.pick(TEAM_HOME), { s: prng.pick(team.entry.stems) }),
    ),
    kind: "teamHome",
    circle: team.circle,
    home: true,
    members: uniqueIds([
      ...pickMembers(context, { pool: team.pool, share: 0.9, min: 2, noise: 2, botChance: 0.2 }),
      ...team.guests,
    ]),
    topic: optionalText(context, `Home of the ${label} team`),
    activity: mixedActivity(context, { medium: 40, high: 60 }),
  });

  return [
    home,
    ...Array.map(teamSlots(team, count - 1), (slot) => slotSpec(context, { team, slot })),
  ];
};
