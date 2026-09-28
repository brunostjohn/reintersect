import type { NormalizedProposal, ProposalChannel } from "@reintersect/slack-export/proposal";
import type { SlackProposalCheck } from "#evals/slack/types";
import { exportNewestMessageMs, isChannelStillLive } from "@reintersect/slack-export/proposal";
import { Array, HashSet, Option, pipe } from "effect";

const FOLDED_NAME = /^(incident|inc|launch)-/;

const INCIDENT_NAME = /^(incident|inc)-/;

const PROJECT_NAME = /^(proj|project)-/;

const ENGINEERING_TARGET = /engineering|eng|platform|infra/i;

export const LONG_PROJECT_MIN_MEMBERS = 25;

type FoldCheck = Extract<
  SlackProposalCheck,
  | "ephemeralFolded"
  | "archivedIncidentsFolded"
  | "foldTargetsEngineering"
  | "longProjectsGrouped"
  | "liveChannelsNotFolded"
>;

interface FoldChecksOptions {
  readonly channels: ReadonlyArray<ProposalChannel>;
  readonly normalized: NormalizedProposal;
  readonly rawFoldIds: ReadonlyArray<string>;
}

const idsWhere = (
  channels: ReadonlyArray<ProposalChannel>,
  predicate: (channel: ProposalChannel) => boolean,
) =>
  pipe(
    channels,
    Array.filter((channel) => !channel.isGeneral && predicate(channel)),
    Array.map(({ slackChannelId }) => slackChannelId),
  );

export const slackFoldChecks = ({
  channels,
  normalized,
  rawFoldIds,
}: FoldChecksOptions): Readonly<Record<FoldCheck, boolean>> => {
  const folded = HashSet.fromIterable(Array.map(normalized.folds, ({ channelId }) => channelId));
  const grouped = HashSet.fromIterable(
    Array.flatMap(normalized.groups, ({ channelIds }) => channelIds),
  );
  const isFolded = (id: string) => HashSet.has(folded, id);
  const isLive = Option.match(exportNewestMessageMs(channels), {
    onNone: () => () => false,
    onSome: (exportNewestMs) => (channel: ProposalChannel) =>
      isChannelStillLive({
        isArchived: channel.isArchived,
        newestMessageAtMs: channel.newestMessageAtMs,
        exportNewestMs,
      }),
  });

  return {
    ephemeralFolded: Array.every(
      idsWhere(channels, (channel) => FOLDED_NAME.test(channel.name) && !isLive(channel)),
      isFolded,
    ),
    archivedIncidentsFolded: Array.every(
      idsWhere(channels, ({ name, isArchived }) => isArchived && INCIDENT_NAME.test(name)),
      isFolded,
    ),
    foldTargetsEngineering: Array.every(
      Array.filter(normalized.folds, ({ channelId }) =>
        Array.some(
          channels,
          (channel) => channel.slackChannelId === channelId && FOLDED_NAME.test(channel.name),
        ),
      ),
      ({ groupIndex }) =>
        Option.exists(
          Array.get(normalized.groups, groupIndex),
          (group) => group.isGeneral || ENGINEERING_TARGET.test(group.name),
        ),
    ),
    longProjectsGrouped: Array.every(
      idsWhere(
        channels,
        ({ name, memberCount }) =>
          PROJECT_NAME.test(name) && (memberCount ?? 0) >= LONG_PROJECT_MIN_MEMBERS,
      ),
      (id) => HashSet.has(grouped, id) && !isFolded(id),
    ),
    liveChannelsNotFolded: Array.every(
      idsWhere(channels, isLive),
      (id) => !(isFolded(id) || rawFoldIds.includes(id)),
    ),
  };
};
