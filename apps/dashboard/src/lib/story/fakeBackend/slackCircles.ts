import type { ConfirmSlackCirclesArgsSchema } from "@reintersect/zero/mutations";
import type { SlackWorld } from "./slackWorld.svelte";
import { Array, HashSet, Option } from "effect";
import { GENERAL_TEAM_ID } from "./slackRows";

type ConfirmCirclesArgs = typeof ConfirmSlackCirclesArgsSchema.Encoded;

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

export const applyConfirmCircles = (slack: SlackWorld, args: ConfirmCirclesArgs) => {
  const { fields } = slack;

  if (fields === null || fields.id !== args.importId) {
    throw new Error("That Slack import isn't in this Workspace.");
  }
  if (fields.status !== "active" || fields.circlesConfirmedAt !== null) {
    throw new Error("This import can't change its Circles anymore.");
  }

  const confirmedIds = HashSet.fromIterable(Array.map(args.groups, ({ groupId }) => groupId));

  for (const group of args.groups) {
    if (group.target._tag === "create") {
      const taken = HashSet.fromIterable(Array.map(slack.circles, (circle) => circle.slug));

      slack.circles.push({
        id: group.target.teamId,
        slug: slugFor(group.target.slug, taken),
        name: group.name,
        emoji: group.emoji,
      });
    }
  }

  const confirmed = Array.map(args.groups, (group, position) => {
    const existing = Array.findFirst(slack.groups, (candidate) => candidate.id === group.groupId);
    const base = Option.getOrElse(existing, () => ({
      id: group.groupId,
      importId: args.importId,
      isGeneral: false,
      proposedReason: null,
      promotionCompletedAt: null,
      createdAt: args.createdAt,
    }));

    return {
      ...base,
      name: group.name,
      emoji: group.emoji,
      position,
      confirmed: true,
      teamId: group.target.teamId,
      updatedAt: args.createdAt,
    };
  });

  slack.groups = confirmed;

  for (const channel of slack.channels) {
    const fold = Array.findFirst(args.folds, ({ channelId }) => channelId === channel.id);
    const placement = Array.findFirst(args.groups, (group) =>
      Array.contains(group.channelIds, channel.id),
    );

    Option.match(fold, {
      onSome: ({ groupId }) =>
        Object.assign(channel, { groupId, decision: "fold", skipReason: null }),
      onNone: () =>
        Option.match(placement, {
          onNone: () =>
            Object.assign(channel, {
              groupId: null,
              decision: "skip",
              skipReason: channel.skipReason ?? "user",
            }),
          onSome: (group) =>
            Object.assign(channel, {
              groupId: HashSet.has(confirmedIds, group.groupId) ? group.groupId : null,
              decision: group.channelIds.length > 1 ? "merge" : "keep",
              skipReason: null,
            }),
        }),
    });
  }

  slack.patch({ circlesConfirmedAt: args.createdAt, wizardStep: "people" });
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
        : {
            _tag: "create" as const,
            teamId: slack.ids.make("team"),
            teamMemberId: slack.ids.make("teammember"),
            slug: group.name,
            visibility: "public" as const,
          };

    return Array.isNonEmptyReadonlyArray(channelIds)
      ? Option.some({ groupId: group.id, name: group.name, emoji: group.emoji, channelIds, target })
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
};
