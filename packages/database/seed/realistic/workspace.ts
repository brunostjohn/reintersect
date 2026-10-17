import type { OwnMessages, Timed } from "./membership";
import type { SeedProfile } from "./profile";
import type { CardOp } from "./types";
import { Array, HashMap, HashSet, Option, Order, Record } from "effect";
import { agentConversationRows } from "./agentChats";
import { personalAgentSpecs } from "./agentSpecs";
import { callRows } from "./calls";
import { circleStatusRows, circleTeams, peopleRows, teamRows } from "./circles";
import { extraDismissalOps } from "./dismissal";
import { directMessageRows } from "./dms";
import { extraCalls, extraDecisionOps } from "./extras";
import { seedId } from "./ids";
import { planInstance } from "./instancePlan";
import { planInstances } from "./instances";
import { personByKey } from "./people";
import { planRows } from "./planRows";

const ownMessages = (
  comments: ReadonlyArray<{ readonly authorId: string; readonly createdAt: Date }>,
) =>
  HashMap.fromIterable(
    Array.map(
      Record.toEntries(Array.groupBy(comments, ({ authorId }) => authorId)),
      ([authorId, authored]) => {
        const times = Array.map(authored, ({ createdAt }) => createdAt.getTime());
        const own: OwnMessages = {
          first: Array.min(times, Order.number),
          last: Array.max(times, Order.number),
        };

        return [authorId, own] as const;
      },
    ),
  );

const largest = (ids: ReadonlyArray<string>) =>
  Array.match(Array.sort(ids, Order.string), {
    onEmpty: () => null,
    onNonEmpty: (sorted) => Array.lastNonEmpty(sorted),
  });

const planWorkspace = (profile: SeedProfile, nowMs: number) => {
  const id = (key: string) => seedId(profile.idPrefix, key);
  const organizer = Option.getOrThrow(personByKey(profile.people, "bruno"));
  const instances = planInstances(profile, nowMs);
  const teams = circleTeams({ profile, instances, id });
  const teamIdOf = HashMap.fromIterable(
    Array.map(teams, ({ circle, teamId }) => [circle.key, teamId] as const),
  );
  const contextOf = (instance: (typeof instances)[number]) => ({
    instance,
    teamId: Option.getOrThrow(HashMap.get(teamIdOf, instance.circleKey)),
    organizationId: profile.orgId,
    organizerMemberId: organizer.memberId,
    nowMs,
    id,
  });
  const firstPass = Array.map(instances, (instance) => planInstance(contextOf(instance)));
  const decisionOps = extraDecisionOps({ plans: firstPass, profile, nowMs });
  const dismissalOps = extraDismissalOps({ plans: firstPass, decisionOps, profile, nowMs });
  const opsFor = (instanceKey: string): ReadonlyArray<CardOp> => [
    ...Option.getOrElse(HashMap.get(decisionOps, instanceKey), () => []),
    ...Option.getOrElse(HashMap.get(dismissalOps, instanceKey), () => []),
  ];
  const plans = Array.map(instances, (instance, index) =>
    Array.match(opsFor(instance.key), {
      onEmpty: () => Array.unsafeGet(firstPass, index),
      onNonEmpty: (ops) =>
        planInstance(contextOf(instance), (key) => Array.filter(ops, (op) => op.key === key)),
    }),
  );

  return { id, teams, plans };
};

export const buildWorkspace = (profile: SeedProfile, nowMs: number) => {
  const { id, teams, plans } = planWorkspace(profile, nowMs);
  const rows = Array.map(plans, planRows);
  const extra = Array.getSomes(
    Array.map(extraCalls(plans, nowMs), ({ plan, call }) => callRows(plan, call)),
  );
  const entries = [
    ...Array.flatMap(rows, ({ entries: values }) => values),
    ...Array.map(extra, ({ entry }) => entry),
  ];
  const activities = Array.flatMap(rows, ({ activities: values }) => values);
  const events = [
    ...Array.flatMap(rows, ({ replyEvents: values }) => values),
    ...Array.flatMap(rows, ({ otherEvents: values }) => values),
    ...Array.flatMap(extra, ({ events: callEvents }) => callEvents),
  ];
  const feedEvents = Array.flatMap(rows, ({ feedEvents: values }) => values);
  const eventsByPost = Array.groupBy(events, ({ rootPostId }) => rootPostId);
  const comments = Array.flatMap(rows, ({ comments: values }) => values);
  const byId = Order.mapInput(Order.string, ({ id: rowId }: Timed) => rowId);
  const teamTables = Array.map(teams, (team, index) => {
    const teamEntries = Array.sort(
      Array.filter(entries, ({ teamId }) => teamId === team.teamId),
      byId,
    );
    const teamActivities = Array.sort(
      Array.filter(activities, ({ teamId }) => teamId === team.teamId),
      byId,
    );

    return teamRows({
      profile,
      team,
      index,
      id,
      nowMs,
      marks: {
        latestStreamEntryId: largest(Array.map(teamEntries, ({ id: entryId }) => entryId)),
        latestActivityId: largest(Array.map(teamActivities, ({ id: activityId }) => activityId)),
        promoted: Array.filter(feedEvents, ({ teamId }) => teamId === team.teamId).length,
        entries: teamEntries,
        activities: teamActivities,
        own: ownMessages(Array.filter(comments, ({ teamId }) => teamId === team.teamId)),
        createdAt: Array.reduce(teamEntries, nowMs, (earliest, { createdAt }) =>
          Math.min(earliest, createdAt.getTime()),
        ),
      },
    });
  });
  const agentSpecs = [
    ...personalAgentSpecs({
      profile,
      nowMs,
      circleTeamIds: (memberId) =>
        Array.filterMap(teams, ({ teamId, members, joined }) =>
          Array.some(
            members,
            (member) => member.memberId === memberId && HashSet.has(joined, member.key),
          )
            ? Option.some(teamId)
            : Option.none(),
        ),
    }),
    ...Array.flatMap(rows, ({ runSpecs: values }) => values),
  ];
  const directMessages = directMessageRows(profile, nowMs);
  const posts = Array.flatMap(rows, ({ posts: values }) => values);
  const organizer = Option.getOrThrow(personByKey(profile.people, "bruno"));

  return {
    people: peopleRows(profile),
    teams: Array.map(teamTables, ({ team }) => team),
    teamHeads: Array.map(teamTables, ({ head }) => head),
    teamMembers: Array.flatMap(teamTables, ({ members }) => members),
    teamMemberReadStates: Array.flatMap(teamTables, ({ readStates }) => readStates),
    circleStatuses: Array.flatMap(teams, (team) =>
      circleStatusRows({
        team,
        postIds: Array.filterMap(posts, ({ id: postId, teamId }) =>
          teamId === team.teamId ? Option.some(postId) : Option.none(),
        ),
        reviewerMemberId: organizer.memberId,
        nowMs,
        id,
      }),
    ),
    posts,
    postCounts: Array.map(
      Array.flatMap(rows, ({ postCounts: values }) => values),
      (counts) => ({ ...counts, eventCount: eventsByPost[counts.id]?.length ?? 0 }),
    ),
    comments,
    entries,
    events,
    activities,
    feedEvents,
    uploads: Array.flatMap(rows, ({ uploads: values }) => values),
    cards: Array.flatMap(rows, ({ cards: values }) => values),
    conversationMembers: Array.flatMap(rows, ({ conversationMembers: values }) => values),
    statusChanges: Array.flatMap(rows, ({ statusChanges: values }) => values),
    reactions: Array.flatMap(rows, ({ reactions: values }) => values),
    dismissals: Array.flatMap(rows, ({ dismissals: values }) => values),
    proactive: Array.flatMap(rows, ({ proactive: values }) => values),
    decisionRuns: Array.flatMap(rows, ({ decisionRuns: values }) => values),
    decisions: Array.flatMap(rows, ({ decisions: values }) => values),
    decisionParticipants: Array.flatMap(rows, ({ decisionParticipants: values }) => values),
    decisionLinks: Array.flatMap(rows, ({ decisionLinks: values }) => values),
    calls: [
      ...Array.flatMap(rows, ({ calls: values }) => values),
      ...Array.map(extra, ({ call }) => call),
    ],
    callParticipants: [
      ...Array.flatMap(rows, ({ callParticipants: values }) => values),
      ...Array.flatMap(extra, ({ participants }) => participants),
    ],
    agentChats: Array.map(agentSpecs, agentConversationRows),
    directMessages: Array.flatMap(directMessages, ({ messages }) => messages),
    directConversations: Array.flatMap(directMessages, ({ conversations }) => conversations),
  };
};

export type WorkspaceRows = ReturnType<typeof buildWorkspace>;
