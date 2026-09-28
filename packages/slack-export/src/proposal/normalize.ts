import type { SlackCircleProposal } from "./schema.ts";
import type {
  NormalizedProposal,
  NormalizedProposalFold,
  NormalizedProposalGroup,
  ProposalChannel,
  ProposalSkip,
} from "./types.ts";
import { Array, HashMap, HashSet, Option, pipe } from "effect";
import {
  DEFAULT_CIRCLE_EMOJI,
  deterministicSkipReason,
  ephemeralHint,
  titleCase,
} from "./deterministic.ts";
import { resolveFoldTarget } from "./foldTarget.ts";
import { exportNewestMessageMs, isChannelStillLive } from "./liveness.ts";
import {
  channelMentioner,
  cleanName,
  MAX_REASON_LENGTH,
  normalizeEmoji,
  truncate,
} from "./text.ts";

const GENERAL_NAME = "General";

interface NormalizeProposalOptions {
  readonly proposal: SlackCircleProposal;
  readonly channels: ReadonlyArray<ProposalChannel>;
}

interface NormalizeState {
  readonly assigned: HashSet.HashSet<string>;
  readonly groups: ReadonlyArray<NormalizedProposalGroup>;
  readonly skipped: ReadonlyArray<ProposalSkip>;
}

interface PendingFold {
  readonly channelId: string;
  readonly into: string;
  readonly reason: string;
}

interface FoldState {
  readonly state: NormalizeState;
  readonly folds: ReadonlyArray<NormalizedProposalFold>;
}

interface GroupCandidate {
  readonly name: string;
  readonly emoji: string;
  readonly channelIds: ReadonlyArray<string>;
  readonly reason: string;
}

const nameKey = (name: string) => name.toLowerCase();

const addGroup = (state: NormalizeState, candidate: GroupCandidate): NormalizeState => {
  const channelIds = Array.dedupe(
    Array.filter(candidate.channelIds, (id) => !HashSet.has(state.assigned, id)),
  );

  if (!Array.isNonEmptyReadonlyArray(channelIds)) return state;

  const assigned = HashSet.union(state.assigned, HashSet.fromIterable(channelIds));
  const existing = Array.findFirstIndex(
    state.groups,
    (group) => nameKey(group.name) === nameKey(candidate.name),
  );

  return Option.match(existing, {
    onNone: () => ({
      ...state,
      assigned,
      groups: [
        ...state.groups,
        {
          name: candidate.name,
          emoji: normalizeEmoji(candidate.emoji),
          channelIds,
          reason: truncate(candidate.reason, MAX_REASON_LENGTH),
          isGeneral: false,
        },
      ],
    }),
    onSome: (index) => ({
      ...state,
      assigned,
      groups: Array.modify(state.groups, index, (group) => ({
        ...group,
        channelIds: Array.appendAll(group.channelIds, channelIds),
      })),
    }),
  });
};

const addSkip = (state: NormalizeState, skip: ProposalSkip): NormalizeState =>
  HashSet.has(state.assigned, skip.channelId)
    ? state
    : {
        ...state,
        assigned: HashSet.add(state.assigned, skip.channelId),
        skipped: [...state.skipped, skip],
      };

const initialState = (general: Option.Option<ProposalChannel>): NormalizeState =>
  Option.match(general, {
    onNone: () => ({ assigned: HashSet.empty(), groups: [], skipped: [] }),
    onSome: (channel) => ({
      assigned: HashSet.make(channel.slackChannelId),
      groups: [
        {
          name: GENERAL_NAME,
          emoji: DEFAULT_CIRCLE_EMOJI,
          channelIds: Array.of(channel.slackChannelId),
          reason: "Your Slack general channel",
          isGeneral: true,
        },
      ],
      skipped: [],
    }),
  });

const placeUnassigned = (state: NormalizeState, channel: ProposalChannel) =>
  Option.match(deterministicSkipReason(channel), {
    onNone: () =>
      addGroup(state, {
        name: cleanName(titleCase(channel.name)) || channel.slackChannelId,
        emoji: DEFAULT_CIRCLE_EMOJI,
        channelIds: [channel.slackChannelId],
        reason: "",
      }),
    onSome: (reason) => addSkip(state, { channelId: channel.slackChannelId, reason }),
  });

export const normalizeProposal = ({
  proposal,
  channels,
}: NormalizeProposalOptions): NormalizedProposal => {
  const byId = HashMap.fromIterable(
    Array.map(channels, (channel) => [channel.slackChannelId, channel] as const),
  );
  const general = Array.findFirst(channels, (channel) => channel.isGeneral);
  const known = (id: string) => HashMap.has(byId, id);
  const exportNewestMs = exportNewestMessageMs(channels);
  const isLive = (channel: ProposalChannel) =>
    Option.exists(exportNewestMs, (newestMs) =>
      isChannelStillLive({ ...channel, exportNewestMs: newestMs }),
    );
  const foldable = (id: string) =>
    Option.exists(HashMap.get(byId, id), (channel) => !(channel.isGeneral || isLive(channel)));
  const mentionChannels = channelMentioner(channels);

  const archived = Array.filterMap(channels, (channel) =>
    Option.liftPredicate(
      { channelId: channel.slackChannelId, reason: "archived" as const },
      () => channel.isArchived && !channel.isGeneral && Option.isNone(ephemeralHint(channel)),
    ),
  );

  const withForced = Array.reduce(archived, initialState(general), addSkip);

  const modelFolds = pipe(
    proposal.folds,
    Array.filter(
      (fold) => foldable(fold.channelId) && !HashSet.has(withForced.assigned, fold.channelId),
    ),
    Array.dedupeWith((left, right) => left.channelId === right.channelId),
    Array.map(
      (fold): PendingFold => ({
        channelId: fold.channelId,
        into: cleanName(fold.into),
        reason: mentionChannels(fold.reason),
      }),
    ),
  );

  const folded = HashSet.fromIterable(Array.map(modelFolds, (fold) => fold.channelId));
  const unfolded = (id: string) => known(id) && !HashSet.has(folded, id);

  const withGroups = Array.reduce(proposal.groups, withForced, (state, group) => {
    const channelIds = Array.filter(group.channelIds, unfolded);
    const firstName = pipe(
      Array.head(channelIds),
      Option.flatMap((id) => HashMap.get(byId, id)),
      Option.map((channel) => titleCase(channel.name)),
      Option.getOrElse(() => ""),
    );

    return addGroup(state, {
      name: cleanName(group.name) || cleanName(firstName),
      emoji: group.emoji,
      channelIds,
      reason: mentionChannels(group.reason),
    });
  });

  const withSkips = Array.reduce(
    Array.filter(proposal.skipped, (skip) => unfolded(skip.channelId) && skip.reason !== "private"),
    withGroups,
    addSkip,
  );

  const [settled, ephemeral] = Array.partition(
    Array.filter(
      channels,
      (channel) =>
        !(
          HashSet.has(withSkips.assigned, channel.slackChannelId) ||
          HashSet.has(folded, channel.slackChannelId)
        ),
    ),
    (channel) => !(channel.isGeneral || isLive(channel)) && Option.isSome(ephemeralHint(channel)),
  );

  const withUnassigned = Array.reduce(settled, withSkips, placeUnassigned);

  const pending = Array.appendAll(
    modelFolds,
    Array.map(
      ephemeral,
      (channel): PendingFold => ({ channelId: channel.slackChannelId, into: "", reason: "" }),
    ),
  );

  const initialFolds: FoldState = { state: withUnassigned, folds: [] };

  const final = Array.reduce(pending, initialFolds, ({ state, folds }, fold) =>
    Option.match(HashMap.get(byId, fold.channelId), {
      onNone: () => ({ state, folds }),
      onSome: (channel) =>
        Option.match(resolveFoldTarget({ into: fold.into, channel, groups: state.groups, byId }), {
          onNone: () => ({ state: placeUnassigned(state, channel), folds }),
          onSome: (groupIndex) => ({
            state,
            folds: [
              ...folds,
              {
                channelId: fold.channelId,
                groupIndex,
                reason: truncate(fold.reason, MAX_REASON_LENGTH),
              },
            ],
          }),
        }),
    }),
  );

  return { groups: final.state.groups, folds: final.folds, skipped: final.state.skipped };
};
