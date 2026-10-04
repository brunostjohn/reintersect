import type {
  ActiveDepartment,
  ActiveTeam,
  DepartmentEntry,
  GeneratedPerson,
  OfficeEntry,
  Organization,
  Prng,
  TeamEntry,
  WorkspaceChannelCount,
} from "#evals/slack/workspace/types";
import { Array, HashSet, Order, pipe, Record } from "effect";
import { DEPARTMENTS } from "#evals/slack/workspace/departments";
import { COMPANY_PREFIXES, COMPANY_SUFFIXES, OFFICES } from "#evals/slack/workspace/names";

const MAX_PEOPLE = 1500;

const PEOPLE_PER_CHANNEL = 1.5;

const SEED_PEOPLE_PER_TEAM = 3;

interface CatalogTeam {
  readonly entry: TeamEntry;
  readonly department: DepartmentEntry;
}

type PersonDraft = Omit<GeneratedPerson, "sourceUserId">;

const CATALOG = Array.flatMap(DEPARTMENTS, (department) =>
  Array.map(department.teams, (entry): CatalogTeam => ({ entry, department })),
);

const teamWeight = ({ entry, department }: CatalogTeam) => entry.weight * department.weight;

const byWeightedKey = Order.mapInput(Order.number, ([key]: readonly [number, CatalogTeam]) => key);

const selectTeams = (prng: Prng, channelCount: WorkspaceChannelCount) => {
  const teamCount = Math.min(
    CATALOG.length,
    Math.max(10, Math.round(Math.sqrt(channelCount) * 1.1)),
  );
  const keyed = Array.map(
    CATALOG,
    (team) => [-Math.log(1 - prng.float()) / teamWeight(team), team] as const,
  );
  const [selected] = Array.splitNonEmptyAt(Array.sort(keyed, byWeightedKey), teamCount);

  return Array.map(selected, ([, team]) => team);
};

interface DraftOptions {
  readonly prng: Prng;
  readonly teams: Array.NonEmptyReadonlyArray<CatalogTeam>;
  readonly offices: Array.NonEmptyReadonlyArray<OfficeEntry>;
  readonly index: number;
}

const draftPerson = ({ prng, teams, offices, index }: DraftOptions): PersonDraft => {
  const seeded = index < SEED_PEOPLE_PER_TEAM * teams.length;
  const isBot = !seeded && prng.chance(0.03);
  const isDeleted = !(seeded || isBot) && prng.chance(0.08);
  const isGuest = !(seeded || isBot || isDeleted) && prng.chance(0.04);
  const isManager = !(isBot || isGuest) && prng.chance(0.08);
  const primary = seeded
    ? Array.unsafeGet(teams, index % teams.length)
    : prng.weighted(teams, teamWeight);
  const sameDepartment = Array.filter(
    teams,
    (team) => team.department.slug === primary.department.slug && team !== primary,
  );
  const second = prng.chance(0.12) ? [prng.pick(teams)] : [];
  const managed = isManager ? prng.sample(sameDepartment, prng.int(1, 2)) : [];
  const office = prng.chance(0.7)
    ? prng.weighted(offices, (candidate) => (candidate === offices[0] ? 3 : 1)).slug
    : null;

  return {
    isBot,
    isDeleted,
    isGuest,
    isManager,
    teams: isBot
      ? []
      : Array.dedupe(Array.map([primary, ...second, ...managed], (t) => t.entry.slug)),
    office: isBot ? null : office,
  };
};

const companyName = (prng: Prng) => {
  const companySlug = `${prng.pick(COMPANY_PREFIXES)}${prng.pick(COMPANY_SUFFIXES)}`;

  return {
    companySlug,
    workspaceName: `${companySlug.charAt(0).toUpperCase()}${companySlug.slice(1)}`,
  };
};

const userIds = (people: ReadonlyArray<GeneratedPerson>) =>
  Array.map(people, (person) => person.sourceUserId);

export const buildOrganization = (
  prng: Prng,
  channelCount: WorkspaceChannelCount,
): Organization => {
  const catalogTeams = selectTeams(prng, channelCount);
  const officeCount = Math.min(OFFICES.length, Math.max(2, Math.round(channelCount / 250)));
  const [offices] = Array.splitNonEmptyAt(prng.shuffleNonEmpty(OFFICES), officeCount);
  const peopleCount = Math.min(MAX_PEOPLE, Math.round(channelCount * PEOPLE_PER_CHANNEL));

  const drafts = Array.makeBy(peopleCount, (index) =>
    draftPerson({ prng, teams: catalogTeams, offices, index }),
  );
  const people = Array.map(
    prng.shuffle(drafts),
    (draft, index): GeneratedPerson => ({
      ...draft,
      sourceUserId: `U${String(index + 1).padStart(6, "0")}`,
    }),
  );
  const humans = Array.filter(people, (person) => !(person.isBot || person.isGuest));
  const departmentTeamCounts = Array.groupBy(catalogTeams, (team) => team.department.slug);

  const teams = Array.map(catalogTeams, ({ entry, department }): ActiveTeam => {
    const inTeam = Array.filter(humans, (person) => person.teams.includes(entry.slug));
    const sharesDepartment = (departmentTeamCounts[department.slug]?.length ?? 0) > 1;

    return {
      entry,
      department,
      circle: sharesDepartment ? `team:${entry.slug}` : `dept:${department.slug}`,
      pool: userIds(inTeam),
      guests: userIds(Array.filter(people, (p) => p.isGuest && p.teams[0] === entry.slug)),
      managers: userIds(Array.filter(inTeam, (person) => person.isManager)),
    };
  });

  const departments = pipe(
    Array.groupBy(teams, (team) => team.department.slug),
    Record.values,
    Array.map(
      (departmentTeams): ActiveDepartment => ({
        entry: Array.headNonEmpty(departmentTeams).department,
        teams: departmentTeams,
        pool: Array.dedupe(Array.flatMap(departmentTeams, (team) => team.pool)),
        managers: Array.dedupe(Array.flatMap(departmentTeams, (team) => team.managers)),
      }),
    ),
  );

  return {
    ...companyName(prng),
    people,
    humans: userIds(humans),
    bots: userIds(Array.filter(people, (person) => person.isBot)),
    deleted: HashSet.fromIterable(userIds(Array.filter(people, (person) => person.isDeleted))),
    departments,
    teams,
    offices,
    officePools: Record.fromEntries(
      Array.map(offices, (office) => [
        office.slug,
        userIds(Array.filter(humans, (person) => person.office === office.slug)),
      ]),
    ),
  };
};
