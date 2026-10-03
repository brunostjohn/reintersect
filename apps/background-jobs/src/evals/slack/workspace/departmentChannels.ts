import type {
  ActiveDepartment,
  GenerationContext,
  RoleProfile,
} from "#evals/slack/workspace/types";
import { Array } from "effect";
import { mixedActivity } from "#evals/slack/workspace/activity";
import {
  fillTemplate,
  labelOf,
  makeSpec,
  maybeCamel,
  optionalText,
  pickMembers,
  uniqueIds,
} from "#evals/slack/workspace/specs";

const DEPARTMENT_HOME: Array.NonEmptyReadonlyArray<string> = [
  "{s}",
  "{s}",
  "{s}-all",
  "all-{s}",
  "{s}-team",
];

const DEPARTMENT_ROLES: ReadonlyArray<RoleProfile> = [
  {
    templates: ["{s}-leads", "{s}-leadership", "{s}-managers"],
    share: 0.1,
    noise: 0,
    isPrivate: true,
    purpose: "{l} leadership",
  },
  {
    templates: ["{s}-announcements", "{s}-announce", "{s}-news"],
    share: 0.9,
    noise: 1,
    isPrivate: false,
    purpose: "Announcements for {l}",
  },
  {
    templates: ["{s}-all-hands", "{s}-sync", "{s}-weekly"],
    share: 0.8,
    noise: 0,
    isPrivate: false,
    purpose: "{l} weekly sync",
  },
  {
    templates: ["ask-{s}", "{s}-help"],
    share: 0.4,
    noise: 8,
    isPrivate: false,
    purpose: "Ask {l} anything",
  },
  {
    templates: ["{s}-social", "{s}-random"],
    share: 0.5,
    noise: 1,
    isPrivate: false,
    purpose: "{l} social",
  },
  { templates: ["{s}-hiring"], share: 0.15, noise: 0, isPrivate: true, purpose: "{l} hiring" },
];

interface DepartmentChannelsOptions {
  readonly department: ActiveDepartment;
  readonly extras: number;
}

export const departmentChannels = (
  context: GenerationContext,
  { department, extras }: DepartmentChannelsOptions,
) => {
  const { prng } = context;
  const circle = `dept:${department.entry.slug}`;
  const values = () => ({
    s: prng.pick(department.entry.stems),
    l: labelOf(department.entry.slug),
  });
  const home = makeSpec({
    name: fillTemplate(prng.pick(DEPARTMENT_HOME), values()),
    kind: "departmentHome",
    circle,
    home: true,
    members: pickMembers(context, { pool: department.pool, share: 0.9, min: 2, noise: 2 }),
    topic: optionalText(context, `Everyone in ${labelOf(department.entry.slug)}`),
    activity: mixedActivity(context, { medium: 40, high: 60 }),
  });

  const others = Array.map(Array.take(prng.shuffle(DEPARTMENT_ROLES), extras), (profile) => {
    const members = pickMembers(context, {
      pool: department.pool,
      share: profile.share,
      min: 2,
      noise: profile.noise,
    });

    return makeSpec({
      name: maybeCamel(context, fillTemplate(prng.pick(profile.templates), values())),
      kind: "department",
      circle,
      members: profile.isPrivate ? uniqueIds([...members, ...department.managers]) : members,
      purpose: optionalText(context, fillTemplate(profile.purpose, values())),
      isPrivate: profile.isPrivate,
      activity: mixedActivity(context, { dead: 5, low: 20, medium: 50, high: 25 }),
    });
  });

  return [home, ...others];
};
