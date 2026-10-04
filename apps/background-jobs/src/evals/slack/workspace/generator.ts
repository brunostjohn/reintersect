import type { GroupingChannel, GroupingInput } from "@reintersect/chat-import/grouping";
import type {
  ChannelSpec,
  GeneratedWorkspace,
  GenerateWorkspaceOptions,
  GenerationContext,
} from "#evals/slack/workspace/types";
import { Array, HashSet, Option, Record } from "effect";
import { DAY_MS } from "#evals/slack/workspace/activity";
import { authorshipOf } from "#evals/slack/workspace/authorship";
import {
  companyChannels,
  officeChannels,
  socialChannels,
} from "#evals/slack/workspace/commonChannels";
import { departmentChannels } from "#evals/slack/workspace/departmentChannels";
import {
  ambiguousChannels,
  dormantChannels,
  emptyChannels,
  legacyChannels,
  slackConnect,
} from "#evals/slack/workspace/edgeChannels";
import { incidents, projects, standingProjects } from "#evals/slack/workspace/ephemeralChannels";
import { HIDDEN_EVIDENCE } from "#evals/slack/workspace/evidence";
import {
  appFeeds,
  humanAlerts,
  humanUpdates,
  webhookFeeds,
} from "#evals/slack/workspace/feedChannels";
import { goldChannel } from "#evals/slack/workspace/gold";
import { CODENAMES } from "#evals/slack/workspace/names";
import { buildOrganization } from "#evals/slack/workspace/people";
import { createPrng } from "#evals/slack/workspace/prng";
import { HIDDEN_REVEAL, revealEvidence } from "#evals/slack/workspace/reveal";
import { allocate, quota, SIZE_PROFILES } from "#evals/slack/workspace/sizing";
import { teamChannels } from "#evals/slack/workspace/teamChannels";

export const SLACK_GROUPING_CORPUS_VERSION = "2026-10-02.3";

const GENERATED_NOW_MS = Date.UTC(2026, 8, 30, 12);

const GENERATED_WINDOW_DAYS = 90;

const GENERAL_CHANNEL_CHANCE = 0.85;

const EVIDENCE_STREAM = 0x5e_ed;

const MEMBERS_UNKNOWN_SHARE = 0.03;

const buildSpecs = (context: GenerationContext) => {
  const { prng, org, channelCount } = context;
  const profile = SIZE_PROFILES[channelCount];
  const standingCodenames = Array.take(prng.shuffleNonEmpty(CODENAMES), profile.standingProjects);

  const fixed = [
    ...companyChannels(context, {
      companyWide: profile.companyWide,
      includeGeneral: prng.chance(GENERAL_CHANNEL_CHANCE),
    }),
    ...Array.flatMap(org.departments, (department) =>
      departmentChannels(context, { department, extras: prng.int(...profile.departmentExtras) }),
    ),
    ...Array.flatMap(org.offices, (office) =>
      officeChannels(context, { office, count: prng.int(...profile.officeChannels) }),
    ),
    ...socialChannels(context, { general: profile.socialGeneral, topics: profile.socialTopics }),
    ...standingProjects(context, standingCodenames),
    ...projects(context, {
      count: quota(channelCount, 0.08),
      reservedCodenames: standingCodenames,
    }),
    ...incidents(context, quota(channelCount, 0.08)),
    ...appFeeds(context, quota(channelCount, 0.03)),
    ...slackConnect(context, quota(channelCount, 0.03)),
    ...legacyChannels(context, quota(channelCount, 0.08)),
    ...ambiguousChannels(context, quota(channelCount, 0.02)),
    ...emptyChannels(context, quota(channelCount, 0.008)),
    ...webhookFeeds(context, quota(channelCount, 0.04)),
    ...humanAlerts(context, quota(channelCount, 0.015)),
    ...humanUpdates(context, quota(channelCount, 0.01)),
    ...dormantChannels(context, quota(channelCount, 0.02)),
  ];
  const teamCounts = allocate(
    channelCount - fixed.length,
    Array.map(org.teams, (team) => team.entry.weight * Math.sqrt(Math.max(1, team.pool.length))),
  );

  return [
    ...fixed,
    ...Array.flatMap(Array.zip(org.teams, teamCounts), ([team, count]) =>
      teamChannels(context, { team, count }),
    ),
  ];
};

const uniqueName = (taken: HashSet.HashSet<string>, name: string, attempt: number): string => {
  const candidate = attempt === 1 ? name : `${name}-${attempt}`;

  return HashSet.has(taken, candidate) ? uniqueName(taken, name, attempt + 1) : candidate;
};

const withUniqueNames = (specs: ReadonlyArray<ChannelSpec>) =>
  Array.mapAccum(specs, HashSet.empty<string>(), (taken, spec) => {
    const name = uniqueName(taken, spec.name, 1);

    return [HashSet.add(taken, name), { ...spec, name }];
  })[1];

interface SpecChannelOptions {
  readonly sourceChannelId: string;
  readonly spec: ChannelSpec;
  readonly sourceCreatedAtMs: number;
  readonly membersUnknown: boolean;
}

const specChannel = ({
  sourceChannelId,
  spec,
  sourceCreatedAtMs,
  membersUnknown,
}: SpecChannelOptions): GroupingChannel => ({
  sourceChannelId,
  name: spec.name,
  topic: spec.topic,
  purpose: spec.purpose,
  memberCount: spec.members.length,
  isArchived: spec.isArchived,
  isPrivate: spec.isPrivate,
  isGeneral: spec.isGeneral,
  memberSourceIds: membersUnknown ? [] : spec.members,
  membersUnknown,
  sourceCreatedAtMs,
  kind: "text",
  categoryName: null,
  ...HIDDEN_EVIDENCE,
});

export const generateWorkspace = (options: GenerateWorkspaceOptions): GeneratedWorkspace => {
  const prng = createPrng(options.seed);
  const evidence = createPrng(options.seed, EVIDENCE_STREAM);
  const org = buildOrganization(prng, options.channelCount);
  const context: GenerationContext = {
    prng,
    org,
    nowMs: GENERATED_NOW_MS,
    windowDays: GENERATED_WINDOW_DAYS,
    channelCount: options.channelCount,
  };
  const reveal = options.reveal ?? HIDDEN_REVEAL;

  const specs = withUniqueNames(prng.shuffle(buildSpecs(context)));
  const exportNewestMs = Math.max(
    ...Array.filterMap(specs, (spec) => Option.fromNullable(spec.activity.newestMessageAtMs)),
  );
  const activePeople = HashSet.fromIterable(
    Array.filterMap(org.people, (person) =>
      Option.liftPredicate(person.sourceUserId, () => !(person.isBot || person.isDeleted)),
    ),
  );
  const bots = HashSet.fromIterable(org.bots);
  const identified = Array.map(specs, (spec, index) => ({
    sourceChannelId: `C${String(index + 1).padStart(6, "0")}`,
    spec,
    sourceCreatedAtMs:
      (spec.activity.newestMessageAtMs ?? GENERATED_NOW_MS) - prng.int(14, 1500) * DAY_MS,
  }));

  const gold = Record.fromEntries(
    Array.map(identified, ({ sourceChannelId, spec }) => [
      sourceChannelId,
      goldChannel({
        spec,
        activePeople,
        exportNewestMs,
        windowDays: GENERATED_WINDOW_DAYS,
        authorship: authorshipOf({
          prng: evidence,
          spec,
          posters: Array.filter(spec.members, (id) => !HashSet.has(bots, id)).length,
        }),
      }),
    ]),
  );
  const placeable = Array.filterMap(identified, ({ sourceChannelId, spec }) =>
    Option.liftPredicate(sourceChannelId, () =>
      Option.exists(
        Record.get(gold, sourceChannelId),
        (channel) => channel.disposition === "circle" && !spec.isGeneral,
      ),
    ),
  );
  const membersUnknown = HashSet.fromIterable(
    evidence.sample(placeable, quota(options.channelCount, MEMBERS_UNKNOWN_SHARE)),
  );

  const input: GroupingInput = {
    providerLabel: "Slack",
    channels: Array.map(identified, (entry) =>
      specChannel({
        ...entry,
        membersUnknown:
          reveal.mode !== "export" && HashSet.has(membersUnknown, entry.sourceChannelId),
      }),
    ),
    people: Array.map(org.people, ({ sourceUserId, isBot, isDeleted }) => ({
      sourceUserId,
      isBot,
      isDeleted,
    })),
    nowMs: GENERATED_NOW_MS,
    windowDays: GENERATED_WINDOW_DAYS,
  };
  const revealed = revealEvidence({ input, gold, reveal });

  return {
    input: revealed.input,
    gold,
    workspaceName: org.workspaceName,
    sweep: revealed.sweep,
  };
};
