import type {
  ActivitySignal,
  ChannelRole,
  FeatureSet,
  GroupingChannel,
  GroupingInput,
  GroupingPerson,
  GroupingSkipReason,
} from "./types.ts";
import { Array, HashMap, Option, Order, pipe } from "effect";
import { ephemeralHint } from "#proposal/deterministic";
import { exportNewestMessageMs, isChannelStillLive } from "#proposal/liveness";
import { activitySignalOf } from "./activitySignal.ts";
import { isBotFeed } from "./botFeeds.ts";
import { tokenizeChannelName } from "./tokens.ts";

const BY_CHANNEL_ID = Order.mapInput(
  Order.string,
  (channel: GroupingChannel) => channel.sourceChannelId,
);

const isHuman = (person: GroupingPerson) => !(person.isBot || person.isDeleted);

const membership = (
  memberSourceIds: ReadonlyArray<string>,
  people: HashMap.HashMap<string, GroupingPerson>,
) => {
  const known = Array.filterMap(memberSourceIds, (sourceUserId) =>
    HashMap.get(people, sourceUserId),
  );

  return {
    humanMembers: pipe(
      Array.filter(known, isHuman),
      Array.map((person) => person.sourceUserId),
    ),
    botMemberCount: Array.filter(known, (person) => person.isBot && !person.isDeleted).length,
  };
};

const isMembershipUnknown = (channel: GroupingChannel) =>
  channel.membersUnknown ||
  (Array.isEmptyReadonlyArray(channel.memberSourceIds) && (channel.memberCount ?? 0) > 0);

const placed = (role: Exclude<ChannelRole, "skip">) => ({
  role,
  skipReason: Option.none<GroupingSkipReason>(),
});

const skipped = (reason: GroupingSkipReason) => ({
  role: "skip" as const,
  skipReason: Option.some(reason),
});

interface RoleOptions {
  readonly channel: GroupingChannel;
  readonly ephemeralToken: Option.Option<string>;
  readonly live: boolean;
  readonly humanMemberCount: number;
  readonly botMemberCount: number;
  readonly activitySignal: ActivitySignal;
}

const classify = ({
  channel,
  ephemeralToken,
  live,
  humanMemberCount,
  botMemberCount,
  activitySignal,
}: RoleOptions) => {
  const membersKnown = !isMembershipUnknown(channel);

  if (channel.isGeneral) return placed("general");
  if (Option.isSome(ephemeralToken) && !live) return placed("fold");
  if (channel.isArchived) return skipped("archived");
  if (membersKnown && humanMemberCount === 0) return skipped("empty");
  if (isBotFeed({ ...channel, botMemberCount, humanMemberCount, membersKnown })) {
    return skipped("botFeed");
  }
  if (activitySignal === "inactive") return skipped("inactive");

  return placed("graph");
};

export const buildFeatures = (input: GroupingInput): FeatureSet => {
  const people = HashMap.fromIterable(
    Array.map(input.people, (person) => [person.sourceUserId, person] as const),
  );
  const exportNewestMs = Option.getOrElse(exportNewestMessageMs(input.channels), () => input.nowMs);

  const features = Array.map(Array.sort(input.channels, BY_CHANNEL_ID), (channel, index) => {
    const { humanMembers, botMemberCount } = membership(channel.memberSourceIds, people);
    const { prefix, tokens } = tokenizeChannelName(channel.name);
    const ephemeralToken = ephemeralHint(channel);
    const live = isChannelStillLive({
      isArchived: channel.isArchived,
      newestMessageAtMs: channel.newestMessageAtMs,
      exportNewestMs,
    });
    const activitySignal = activitySignalOf({
      channel,
      nowMs: input.nowMs,
      windowDays: input.windowDays,
    });

    return {
      index,
      channel,
      prefix,
      tokens,
      humanMembers,
      ...classify({
        channel,
        ephemeralToken,
        live,
        humanMemberCount: humanMembers.length,
        botMemberCount,
        activitySignal,
      }),
      ephemeralToken,
      live,
      activitySignal,
    };
  });

  return {
    providerLabel: input.providerLabel,
    features,
    general: Array.findFirstIndex(features, (feature) => feature.channel.isGeneral),
    humanPeopleCount: Array.filter(input.people, isHuman).length,
  };
};
