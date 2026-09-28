import type {
  NormalizedProposal,
  ProposalChannel,
  SlackCircleProposal,
} from "@reintersect/slack-export/proposal";
import type {
  NamedSlackEvalFixture,
  SlackFixtureIntegrity,
  SlackProposalChecks,
  SlackProposalRunArtifact,
  SlackProposalRunResult,
  SlackProposalScore,
} from "#evals/slack/types";
import {
  deterministicSkipReason,
  ephemeralHint,
  normalizeProposal,
  prepareProposalInput,
  SlackCircleProposalSchema,
} from "@reintersect/slack-export/proposal";
import {
  Array,
  Either,
  Equivalence,
  HashMap,
  HashSet,
  Option,
  Order,
  pipe,
  Record,
  Schema,
} from "effect";
import { toProposalChannel } from "#evals/slack/fixtures";
import { slackFoldChecks } from "#evals/slack/foldChecks";

const GENERAL_NAME = "General";

const MAX_NAME_LENGTH = 60;

const MAX_REASON_LENGTH = 200;

const GENERIC_SOCIAL_NAMES = HashSet.make(
  "random",
  "watercooler",
  "water-cooler",
  "off-topic",
  "offtopic",
  "chit-chat",
  "chitchat",
  "banter",
  "lounge",
  "general-chat",
  "social",
  "misc",
  "fun",
);

const TOPICAL_SOCIAL_NAMES = HashSet.make(
  "cats",
  "dogs",
  "pets",
  "music",
  "food",
  "books",
  "gaming",
  "photos",
  "memes",
  "fitness",
);

interface CandidateIdsOptions {
  readonly channels: ReadonlyArray<ProposalChannel>;
  readonly matches: (name: string) => boolean;
}

const candidateIds = ({ channels, matches }: CandidateIdsOptions) =>
  pipe(
    channels,
    Array.filter(
      (channel) => matches(channel.name) && Option.isNone(deterministicSkipReason(channel)),
    ),
    Array.map(({ slackChannelId }) => slackChannelId),
  );

export const inspectSlackFixture = (named: NamedSlackEvalFixture) => {
  const channels = Array.map(named.fixture.channels, toProposalChannel);
  const input = prepareProposalInput(channels);
  const genericSocialIds = candidateIds({
    channels,
    matches: (name) => HashSet.has(GENERIC_SOCIAL_NAMES, name),
  });
  const topicalSocialIds = candidateIds({
    channels,
    matches: (name) => HashSet.has(TOPICAL_SOCIAL_NAMES, name),
  });
  const integrity: SlackFixtureIntegrity = {
    channels: channels.length,
    candidates: input.candidates.length,
    overflow: input.overflow.length,
    deterministicSkips: input.skipped.length,
    foldHints: input.foldHints.length,
    genericSocial: genericSocialIds.length,
    topicalSocial: topicalSocialIds.length,
  };

  return { channels, genericSocialIds, topicalSocialIds, integrity };
};

const codePoints = (value: string) => Array.fromIterable(value).length;

const sortedIds = (ids: ReadonlyArray<string>) => Array.sort(ids, Order.string);

const boundedText = ({ groups }: NormalizedProposal) =>
  Array.every(
    groups,
    ({ name, reason }) =>
      codePoints(name) > 0 &&
      codePoints(name) <= MAX_NAME_LENGTH &&
      codePoints(reason) <= MAX_REASON_LENGTH,
  );

interface ScoreSlackProposalOptions {
  readonly named: NamedSlackEvalFixture;
  readonly proposal: SlackCircleProposal;
}

export const scoreSlackProposal = ({
  named,
  proposal,
}: ScoreSlackProposalOptions): SlackProposalScore => {
  const { channels, genericSocialIds, topicalSocialIds, integrity } = inspectSlackFixture(named);
  const channelIds = Array.map(channels, ({ slackChannelId }) => slackChannelId);
  const known = HashSet.fromIterable(channelIds);
  const normalized = normalizeProposal({ proposal, channels });
  const rawIds = [
    ...Array.flatMap(proposal.groups, ({ channelIds: ids }) => ids),
    ...Array.map(proposal.folds, ({ channelId }) => channelId),
    ...Array.map(proposal.skipped, ({ channelId }) => channelId),
  ];
  const placed = [
    ...Array.flatMap(normalized.groups, ({ channelIds: ids }) => ids),
    ...Array.map(normalized.folds, ({ channelId }) => channelId),
    ...Array.map(normalized.skipped, ({ channelId }) => channelId),
  ];
  const archivedSkips = HashSet.fromIterable(
    Array.filterMap(normalized.skipped, ({ channelId, reason }) =>
      Option.liftPredicate(channelId, () => reason === "archived"),
    ),
  );
  const grouped = HashSet.fromIterable(
    Array.flatMap(normalized.groups, ({ channelIds: ids }) => ids),
  );
  const generalGroups = Array.filter(normalized.groups, ({ isGeneral }) => isGeneral);
  const names = Array.map(normalized.groups, ({ name }) => name.toLowerCase());

  const checks: SlackProposalChecks = {
    schemaValid: Schema.is(SlackCircleProposalSchema)(proposal) && boundedText(normalized),
    everyChannelOnce: Array.getEquivalence(Equivalence.string)(
      sortedIds(placed),
      sortedIds(channelIds),
    ),
    generalIsGeneral: Option.match(
      Array.findFirst(channels, ({ isGeneral }) => isGeneral),
      {
        onNone: () => generalGroups.length === 0,
        onSome: ({ slackChannelId }) =>
          generalGroups.length === 1 &&
          Array.every(
            generalGroups,
            (group) => group.name === GENERAL_NAME && group.channelIds.includes(slackChannelId),
          ),
      },
    ),
    archivedSkipped: Array.every(
      channels,
      (channel) =>
        !channel.isArchived ||
        channel.isGeneral ||
        Option.isSome(ephemeralHint(channel)) ||
        HashSet.has(archivedSkips, channel.slackChannelId),
    ),
    ...slackFoldChecks({
      channels,
      normalized,
      rawFoldIds: Array.map(proposal.folds, ({ channelId }) => channelId),
    }),
    genericSocialMerged:
      genericSocialIds.length < 2 ||
      Array.some(normalized.groups, (group) =>
        Array.every(genericSocialIds, (id) => group.channelIds.includes(id)),
      ),
    topicalSocialApart: Array.every(
      normalized.groups,
      (group) =>
        !(
          Array.some(topicalSocialIds, (id) => group.channelIds.includes(id)) &&
          Array.some(genericSocialIds, (id) => group.channelIds.includes(id))
        ),
    ),
    socialKept: Array.every([...genericSocialIds, ...topicalSocialIds], (id) =>
      HashSet.has(grouped, id),
    ),
    uniqueNames: Array.dedupe(names).length === names.length,
  };
  const outcomes = Record.values(checks);

  return {
    fixture: named.name,
    integrity: {
      ...integrity,
      rawGroups: proposal.groups.length,
      rawAssigned: Array.dedupe(Array.filter(rawIds, (id) => HashSet.has(known, id))).length,
      rawUnknownIds: Array.filter(rawIds, (id) => !HashSet.has(known, id)).length,
      rawDuplicateIds: rawIds.length - Array.dedupe(rawIds).length,
      rawFolds: proposal.folds.length,
      groups: normalized.groups.length,
      folds: normalized.folds.length,
      skipped: normalized.skipped.length,
      assigned: placed.length,
    },
    checks,
    passed: Array.filter(outcomes, (outcome) => outcome).length,
    total: outcomes.length,
  };
};

export const summarizeSlackScores = (scores: ReadonlyArray<SlackProposalScore>) => ({
  scored: scores.length,
  passed: Array.reduce(scores, 0, (sum, score) => sum + score.passed),
  total: Array.reduce(scores, 0, (sum, score) => sum + score.total),
  failedChecks: Array.flatMap(scores, (score) =>
    pipe(
      Record.toEntries(score.checks),
      Array.filter(([, outcome]) => !outcome),
      Array.map(([check]) => `${score.fixture}:${check}`),
    ),
  ),
});

interface ScoreSlackRunOptions {
  readonly artifact: SlackProposalRunArtifact;
  readonly fixtures: ReadonlyArray<NamedSlackEvalFixture>;
}

export const scoreSlackRun = ({ artifact, fixtures }: ScoreSlackRunOptions) => {
  const byName = HashMap.fromIterable(Array.map(fixtures, (named) => [named.name, named] as const));
  const [unmatchedFixtures, scores] = Array.partitionMap(artifact.results, (result) =>
    Option.match(HashMap.get(byName, result.fixture), {
      onNone: () => Either.left(result.fixture),
      onSome: (named) =>
        Either.right({
          run: result.run,
          source: result.source,
          ...scoreSlackProposal({ named, proposal: result.proposal }),
        }),
    }),
  );
  const countSource = (source: SlackProposalRunResult["source"]) =>
    Array.filter(artifact.results, (result) => result.source === source).length;

  return {
    promptVersion: artifact.promptVersion,
    integrity: {
      expectedResults: fixtures.length * artifact.runs,
      completedResults: artifact.results.length,
      modelResults: countSource("model"),
      emptyResults: countSource("empty"),
      failedResults: artifact.failures.length,
      unmatchedFixtures,
      costUsd: Array.reduce(artifact.results, 0, (sum, result) => sum + (result.costUsd ?? 0)),
    },
    summary: summarizeSlackScores(scores),
    scores,
  };
};
