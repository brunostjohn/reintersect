import type { ConfirmSlackCirclesArgsSchema } from "@reintersect/zero/mutations";
import type { Pace } from "./pace.svelte";
import type { SlackWorld } from "./slackWorld.svelte";
import { provenInactive } from "@reintersect/zero/mutations";
import { Array, HashSet, Match, Option } from "effect";
import { GENERAL_TEAM_ID, STORY_MEMBER_ID } from "./slackRows";

type ConfirmCirclesArgs = typeof ConfirmSlackCirclesArgsSchema.Encoded;

type CircleTarget = ConfirmCirclesArgs["groups"][number]["target"];

const CIRCLES_QUEUED_MS = 300;

const CIRCLES_CREATING_MS = 1600;

const slugFor = (name: string, taken: HashSet.HashSet<string>) => {
  const base =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "circle";
  const candidates = Array.makeBy(50, (index) => (index === 0 ? base : `${base}-${index + 1}`));

  return Array.findFirst(candidates, (slug) => !HashSet.has(taken, slug)).pipe(
    Option.getOrElse(() => `${base}-${Date.now()}`),
  );
};

const targetColumns = Match.type<CircleTarget>().pipe(
  Match.tag("existing", ({ teamId }) => ({ teamId, createSlug: null, createVisibility: null })),
  Match.tag("create", ({ slug, visibility }) => ({
    teamId: null,
    createSlug: slug,
    createVisibility: visibility,
  })),
  Match.exhaustive,
);

export const applyConfirmCircles = (slack: SlackWorld, args: ConfirmCirclesArgs) => {
  const { fields } = slack;

  if (fields === null || fields.id !== args.importId) {
    throw new Error("That Slack import isn't in this Workspace.");
  }
  if (fields.status !== "active" || fields.circlesConfirmedAt !== null) {
    throw new Error("This import can't change its Circles anymore.");
  }

  const confirmedIds = HashSet.fromIterable(Array.map(args.groups, ({ groupId }) => groupId));
  const activityWindow = { nowMs: args.createdAt, windowDays: fields.windowDays };
  const foldTargets = HashSet.fromIterable(Array.map(args.folds, ({ groupId }) => groupId));
  const aloneIds = HashSet.fromIterable(
    Array.flatMap(args.groups, ({ groupId, channelIds, target }) =>
      channelIds.length === 1 && target._tag === "create" && !HashSet.has(foldTargets, groupId)
        ? channelIds
        : [],
    ),
  );

  slack.groups = Array.map(
    args.groups,
    ({ groupId, name, emoji, target, widenedChannelIds }, position) => {
      const existing = Array.findFirst(slack.groups, (candidate) => candidate.id === groupId);
      const base = Option.getOrElse(existing, () => ({
        id: groupId,
        importId: args.importId,
        isGeneral: false,
        proposedReason: null,
        promotionCompletedAt: null,
        kind: null,
        matchSource: null,
        matchFacts: null,
        team: undefined,
        createdAt: args.createdAt,
      }));

      return {
        ...base,
        name,
        emoji,
        position,
        confirmed: true,
        ...targetColumns(target),
        widenedChannelIds: [...widenedChannelIds],
        updatedAt: args.createdAt,
      };
    },
  );

  for (const channel of slack.channels) {
    const fold = Array.findFirst(args.folds, ({ channelId }) => channelId === channel.id);
    const placement = Array.findFirst(args.groups, (group) =>
      Array.contains(group.channelIds, channel.id),
    );

    Option.match(fold, {
      onSome: ({ groupId }) =>
        Object.assign(channel, {
          groupId,
          decision: "fold",
          skipReason: null,
          reconnectAfterImport: false,
        }),
      onNone: () =>
        Option.match(placement, {
          onNone: () =>
            Object.assign(channel, {
              groupId: null,
              decision: "skip",
              reconnectAfterImport: false,
              skipReason: Match.value(channel.skipReason).pipe(
                Match.when(Match.is("archived", "empty"), (proposed) => proposed),
                Match.when(
                  () => provenInactive(channel, activityWindow),
                  () => "inactive" as const,
                ),
                Match.when("botFeed", () => "botFeed" as const),
                Match.orElse(() => "user" as const),
              ),
            }),
          onSome: (group) =>
            Object.assign(channel, {
              groupId: HashSet.has(confirmedIds, group.groupId) ? group.groupId : null,
              decision: group.channelIds.length > 1 ? "merge" : "keep",
              skipReason: null,
              reconnectAfterImport:
                channel.reconnectAfterImport && HashSet.has(aloneIds, channel.id),
            }),
        }),
    });
  }

  const offersPartners = Array.some(
    slack.channels,
    ({ id, sharedWithTeamIds }) => sharedWithTeamIds.length > 0 && HashSet.has(aloneIds, id),
  );

  slack.patch({
    circlesConfirmedAt: args.createdAt,
    circlesConfirmedByMemberId: STORY_MEMBER_ID,
    circlesStatus: "queued",
    wizardStep: offersPartners ? "partners" : "people",
  });
};

export const createConfirmedCircles = (slack: SlackWorld) => {
  for (const group of slack.groups) {
    if (group.confirmed && group.teamId === null && group.createSlug !== null) {
      const taken = HashSet.fromIterable(Array.map(slack.circles, ({ slug }) => slug));
      const teamId = slack.ids.make("team");

      slack.circles.push({
        id: teamId,
        slug: slugFor(group.createSlug, taken),
        name: group.name,
        emoji: group.emoji,
      });
      Object.assign(group, { teamId, updatedAt: Date.now() });
    }
  }

  slack.patch({ circlesStatus: "completed" });
};

const failCircleCreation = (slack: SlackWorld) => {
  slack.circlesFailuresLeft -= 1;
  slack.patch({
    status: "failed",
    failedStage: "circles",
    failureCode: "internal",
    circlesStatus: "failed",
  });
};

export const startCircleCreation = (slack: SlackWorld, pace: Pace) => {
  pace.after(CIRCLES_QUEUED_MS, () => slack.patch({ circlesStatus: "running" }));
  pace.after(CIRCLES_QUEUED_MS + CIRCLES_CREATING_MS, () =>
    slack.circlesFailuresLeft > 0 ? failCircleCreation(slack) : createConfirmedCircles(slack),
  );
};

export const acceptProposal = (slack: SlackWorld) => {
  const { importId } = slack;
  if (!importId) return;

  const groups = Array.filterMap(slack.groups, (group) => {
    const channelIds = Array.filterMap(slack.channels, (channel) =>
      channel.groupId === group.id && channel.decision !== "fold"
        ? Option.some(channel.id)
        : Option.none(),
    );
    const target =
      group.teamId === GENERAL_TEAM_ID
        ? { _tag: "existing" as const, teamId: GENERAL_TEAM_ID }
        : { _tag: "create" as const, slug: group.name, visibility: "public" as const };

    return Array.isNonEmptyReadonlyArray(channelIds)
      ? Option.some({
          groupId: group.id,
          name: group.name,
          emoji: group.emoji,
          channelIds,
          widenedChannelIds: [],
          target,
        })
      : Option.none();
  });
  const confirmedGroupIds = HashSet.fromIterable(Array.map(groups, ({ groupId }) => groupId));
  const folds = Array.filterMap(slack.channels, (channel) =>
    channel.decision === "fold" &&
    channel.groupId !== null &&
    HashSet.has(confirmedGroupIds, channel.groupId)
      ? Option.some({ channelId: channel.id, groupId: channel.groupId })
      : Option.none(),
  );
  const placed = HashSet.fromIterable([
    ...Array.flatMap(groups, ({ channelIds }) => channelIds),
    ...Array.map(folds, ({ channelId }) => channelId),
  ]);

  applyConfirmCircles(slack, {
    importId,
    createdAt: Date.now(),
    groups,
    folds,
    skippedChannelIds: Array.filterMap(slack.channels, (channel) =>
      HashSet.has(placed, channel.id) ? Option.none() : Option.some(channel.id),
    ),
  });
  createConfirmedCircles(slack);
};
