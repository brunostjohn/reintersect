import type { Prisma } from "@reintersect/database/generatedClient";
import type { ScriptInstance } from "./instances";
import type { OwnMessages, Timed } from "./membership";
import type { SeedPerson } from "./people";
import type { CircleSpec, SeedProfile } from "./profile";
import {
  CIRCLE_AGENT_ACTOR_ID,
  CIRCLE_AGENT_DISPLAY_NAME,
} from "@reintersect/database/circleAgent";
import { Array, HashMap, HashSet, Option, Record } from "effect";
import { DAY_MS, SEED_TIME_ZONE } from "./calibration";
import { joinedKeys, latestAtOrBefore, membershipTimes, pinPosition } from "./membership";
import { personByKey } from "./people";

export interface CircleTeam {
  readonly circle: CircleSpec;
  readonly teamId: string;
  readonly members: ReadonlyArray<SeedPerson>;
  readonly joined: HashSet.HashSet<string>;
}

interface CircleTeamsOptions {
  readonly profile: SeedProfile;
  readonly instances: ReadonlyArray<ScriptInstance>;
  readonly id: (key: string) => string;
}

export const circleTeams = ({ profile, instances, id }: CircleTeamsOptions) =>
  Array.map(profile.circles, (circle): CircleTeam => {
    const cast = Array.flatMap(
      Array.filter(instances, ({ circleKey }) => circleKey === circle.key),
      ({ cast: castMembers }) => Record.values(castMembers),
    );
    const named = Array.getSomes(
      Array.map(["bruno", "brunore", circle.owner, ...circle.away], (key) =>
        personByKey(profile.people, key),
      ),
    );
    const open = circle.everyone || circle.visibility === "public";
    const members = Array.dedupeWith(
      open ? profile.people : [...named, ...cast],
      (a, b) => a.memberId === b.memberId,
    );
    const everyoneJoined = circle.everyone || circle.visibility === "private";

    return {
      circle,
      teamId: id(`team:${circle.key}`),
      members,
      joined: everyoneJoined
        ? HashSet.fromIterable(Array.map(members, ({ key }) => key))
        : joinedKeys(
            circle,
            Array.map(cast, ({ key }) => key),
          ),
    };
  });

export const peopleRows = (profile: SeedProfile) => ({
  users: Array.filterMap(profile.people, (person) =>
    person.newUser
      ? Option.some({
          id: person.userId,
          name: [person.firstName, person.lastName ?? ""].join(" ").trim(),
          email: person.email,
          emailVerified: true,
          firstName: person.firstName,
          lastName: person.lastName,
        } satisfies Prisma.UserCreateManyInput)
      : Option.none(),
  ),
  members: Array.filterMap(profile.people, (person) =>
    person.newMember
      ? Option.some({
          id: person.memberId,
          organizationId: profile.orgId,
          userId: person.userId,
          role: person.role,
          subtitle: person.subtitle,
          timeZone: SEED_TIME_ZONE,
        } satisfies Prisma.MemberCreateManyInput)
      : Option.none(),
  ),
  actors: [
    ...Array.filterMap(profile.people, (person) =>
      person.newMember
        ? Option.some({
            id: person.memberId,
            kind: "member",
            memberId: person.memberId,
          } satisfies Prisma.ActorCreateManyInput)
        : Option.none(),
    ),
    {
      id: CIRCLE_AGENT_ACTOR_ID,
      kind: "agent",
      displayName: CIRCLE_AGENT_DISPLAY_NAME,
    } satisfies Prisma.ActorCreateManyInput,
  ],
});

export interface TeamWatermarks {
  readonly latestStreamEntryId: string | null;
  readonly latestActivityId: string | null;
  readonly promoted: number;
  readonly entries: ReadonlyArray<Timed>;
  readonly activities: ReadonlyArray<Timed>;
  readonly own: HashMap.HashMap<string, OwnMessages>;
  readonly createdAt: number;
}

interface TeamRowsOptions {
  readonly profile: SeedProfile;
  readonly team: CircleTeam;
  readonly index: number;
  readonly marks: TeamWatermarks;
  readonly nowMs: number;
  readonly id: (key: string) => string;
}

const TEAM_LEAD_MS = 7 * DAY_MS;
const TEAM_AGE_PAD_DAYS = 3;
const TEAM_AGE_STEP_DAYS = 4;
const TEAM_AGE_STEPS = 5;

const circleJoinPolicy = ({ everyone, newMembersJoin }: CircleSpec) => {
  if (everyone) return "everyone" as const;

  return newMembersJoin ? ("default" as const) : ("open" as const);
};

export const teamRows = ({ profile, team, index, marks, nowMs, id }: TeamRowsOptions) => {
  const createdAt = Math.min(
    marks.createdAt - TEAM_LEAD_MS,
    nowMs -
      (profile.days + TEAM_AGE_PAD_DAYS + (index % TEAM_AGE_STEPS) * TEAM_AGE_STEP_DAYS) * DAY_MS,
  );
  const date = (ms: number) => new Date(ms);
  const memberships = Array.map(team.members, (person) => {
    const joined = HashSet.has(team.joined, person.key);
    const { joinedAt, lastVisitedAt } = membershipTimes({
      profile,
      circle: team.circle,
      person,
      joined,
      createdAt,
      own: HashMap.get(marks.own, person.memberId),
      nowMs,
    });
    const teamMemberId = id(`teammember:${team.teamId}:${person.memberId}`);

    return {
      member: {
        id: teamMemberId,
        teamId: team.teamId,
        memberId: person.memberId,
        role: team.circle.owner === person.key ? "owner" : "member",
        notificationMode: "all",
        chatNotificationMode:
          person.key === "bruno" && index % 5 === 2 ? "everything" : "conversations",
        joinedAt: Option.getOrNull(Option.map(joinedAt, date)),
        lastVisitedAt: Option.getOrNull(Option.map(lastVisitedAt, date)),
        pinPosition: Option.getOrNull(
          pinPosition({ profile, circle: team.circle, person, joined }),
        ),
        createdAt: date(createdAt),
      } satisfies Prisma.TeamMemberCreateManyInput,
      readState: {
        id: teamMemberId,
        chatReadEntryId: Option.getOrNull(latestAtOrBefore(marks.entries, lastVisitedAt)),
        lastSeenActivityId: Option.getOrNull(latestAtOrBefore(marks.activities, lastVisitedAt)),
      } satisfies Prisma.TeamMemberReadStateCreateManyInput,
    };
  });

  return {
    team: {
      id: team.teamId,
      name: team.circle.name,
      slug: `${profile.slugPrefix}${team.circle.key}`,
      emoji: team.circle.emoji,
      visibility: team.circle.visibility,
      joinPolicy: circleJoinPolicy(team.circle),
      orgId: profile.orgId,
      kind: "chat",
      createdAt: date(createdAt),
    } satisfies Prisma.TeamCreateManyInput,
    head: {
      id: team.teamId,
      postCount: marks.promoted,
      eventCount: marks.promoted,
      latestStreamEntryId: marks.latestStreamEntryId,
      latestActivityId: marks.latestActivityId,
      createdAt: date(createdAt),
    } satisfies Prisma.TeamHeadCreateManyInput,
    members: Array.map(memberships, ({ member }) => member),
    readStates: Array.map(memberships, ({ readState }) => readState),
  };
};

interface CustomStatus {
  readonly label: string;
  readonly phase: "discussing" | "waiting" | "agreed" | "doing";
  readonly state: "active" | "proposed";
}

const CUSTOM_STATUSES: { readonly [circleKey: string]: ReadonlyArray<CustomStatus> } = {
  design: [
    { label: "Needs a mock", phase: "discussing", state: "active" },
    { label: "Ready for review", phase: "agreed", state: "proposed" },
  ],
  platform: [{ label: "Blocked on infra", phase: "waiting", state: "proposed" }],
  launch: [{ label: "Shipping this week", phase: "doing", state: "active" }],
};

const EXAMPLES_PER_STATUS = 3;

interface CircleStatusRowsOptions {
  readonly team: CircleTeam;
  readonly postIds: ReadonlyArray<string>;
  readonly reviewerMemberId: string;
  readonly nowMs: number;
  readonly id: (key: string) => string;
}

export const circleStatusRows = ({
  team,
  postIds,
  reviewerMemberId,
  nowMs,
  id,
}: CircleStatusRowsOptions) =>
  Array.map(CUSTOM_STATUSES[team.circle.key] ?? [], ({ label, phase, state }, position) => {
    const at = new Date(nowMs - (position + 1) * DAY_MS);

    return {
      id: id(`status:${team.teamId}:${label}`),
      teamId: team.teamId,
      phase,
      label,
      state,
      examplePostIds: [
        ...Array.take(Array.drop(postIds, position * EXAMPLES_PER_STATUS), EXAMPLES_PER_STATUS),
      ],
      position,
      reviewedByMemberId: state === "active" ? reviewerMemberId : null,
      reviewedAt: state === "active" ? at : null,
      createdAt: at,
      updatedAt: at,
    } satisfies Prisma.CircleStatusCreateManyInput;
  });
