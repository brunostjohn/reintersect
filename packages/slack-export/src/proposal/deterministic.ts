import type { SlackChannelSkipReason, SlackCircleProposal } from "./schema.ts";
import type { ClusterHint, FoldHint, PreparedProposalInput, ProposalChannel } from "./types.ts";
import { Array, Either, Option, Order, pipe } from "effect";

export const PROPOSAL_CANDIDATE_LIMIT = 400;

export const DEFAULT_CIRCLE_EMOJI = "💬";

const CLUSTER_PREFIX = /^(incident|inc|alert|alerts|deploy|deploys|standup|build|ci)-/;

const PREFIX_ALIASES: Readonly<Record<string, string>> = {
  inc: "incident",
  alerts: "alert",
  deploys: "deploy",
};

const PREFIX_TOKENS = new Set(["incident", "alert", "deploy", "standup", "build", "ci"]);

export const EPHEMERAL_CHANNEL_PATTERN =
  /^(incident|inc|sev\d*|outage|war-?room|postmortem|launch|proj|project|rfc)[-_]/i;

const EPHEMERAL_ALIASES: Readonly<Record<string, string>> = { inc: "incident" };

const MIN_PREFIX_CLUSTER = 2;

const MIN_TOKEN_CLUSTER = 3;

export const titleCase = (value: string) => {
  const words = value.replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim();

  return `${words.charAt(0).toUpperCase()}${words.slice(1)}`;
};

export const ephemeralHint = (channel: Pick<ProposalChannel, "name">) =>
  pipe(
    Option.fromNullable(EPHEMERAL_CHANNEL_PATTERN.exec(channel.name)),
    Option.flatMap(([, token]) => Option.fromNullable(token)),
    Option.map((token) => token.toLowerCase()),
    Option.map((token) => EPHEMERAL_ALIASES[token] ?? token),
  );

export const deterministicSkipReason = (
  channel: ProposalChannel,
): Option.Option<SlackChannelSkipReason> => {
  if (channel.isGeneral) return Option.none();
  if (Option.isSome(ephemeralHint(channel))) return Option.none();
  if (channel.isArchived) return Option.some("archived");
  if (channel.memberCount === 0 || channel.activeDaysInWindow === 0) return Option.some("empty");

  return Option.none();
};

const clusterToken = (name: string) =>
  Option.match(Option.fromNullable(CLUSTER_PREFIX.exec(name)), {
    onNone: () => name.split(/[-_]/)[0] || name,
    onSome: ([, prefix = ""]) => PREFIX_ALIASES[prefix] ?? prefix,
  });

const clusterMinimum = (token: string) =>
  PREFIX_TOKENS.has(token) ? MIN_PREFIX_CLUSTER : MIN_TOKEN_CLUSTER;

const byMemberCount = Order.combine(
  Order.mapInput(
    Order.reverse(Order.number),
    (channel: ProposalChannel) => channel.memberCount ?? 0,
  ),
  Order.mapInput(Order.string, (channel: ProposalChannel) => channel.name),
);

interface KeyedChannel {
  readonly token: string;
  readonly channelId: string;
}

export const clusterHints = (channels: ReadonlyArray<ProposalChannel>) => {
  const keyed = Array.sort(
    Array.map(
      channels,
      (channel): KeyedChannel => ({
        token: clusterToken(channel.name.toLowerCase()),
        channelId: channel.slackChannelId,
      }),
    ),
    Order.mapInput(Order.string, (entry: KeyedChannel) => entry.token),
  );

  return Array.match(keyed, {
    onEmpty: (): ReadonlyArray<ClusterHint> => [],
    onNonEmpty: (nonEmpty) =>
      pipe(
        Array.groupWith(nonEmpty, (left, right) => left.token === right.token),
        Array.filter((group) => group.length >= clusterMinimum(Array.headNonEmpty(group).token)),
        Array.map(
          (group): ClusterHint => ({
            token: Array.headNonEmpty(group).token,
            channelIds: Array.map(group, (entry) => entry.channelId),
          }),
        ),
      ),
  });
};

export const prepareProposalInput = (
  channels: ReadonlyArray<ProposalChannel>,
): PreparedProposalInput => {
  const general = Array.findFirst(channels, (channel) => channel.isGeneral);

  const [kept, skipped] = Array.partitionMap(
    Array.filter(channels, (channel) => !channel.isGeneral),
    (channel) =>
      Option.match(deterministicSkipReason(channel), {
        onNone: () => Either.left(channel),
        onSome: (reason) => Either.right({ channelId: channel.slackChannelId, reason }),
      }),
  );

  const [candidates, overflow] = Array.splitAt(
    Array.sort(kept, byMemberCount),
    PROPOSAL_CANDIDATE_LIMIT,
  );

  return {
    general: Option.map(general, (channel) => channel.slackChannelId),
    candidates,
    overflow,
    skipped,
    clusters: clusterHints(candidates),
    foldHints: Array.filterMap(candidates, (channel) =>
      Option.map(
        ephemeralHint(channel),
        (token): FoldHint => ({
          channelId: channel.slackChannelId,
          token,
        }),
      ),
    ),
  };
};

export const emptyProposal = (): SlackCircleProposal => ({ groups: [], folds: [], skipped: [] });
