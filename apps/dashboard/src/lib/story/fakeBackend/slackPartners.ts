import type { SlackWorld } from "./slackWorld.svelte";
import { Array, HashSet, Option } from "effect";
import {
  circlesReady,
  isOffered,
  partnerChannels,
} from "$lib/components/slackImport/partners/partnerChannels";

export const offeredPartners = (slack: SlackWorld) =>
  Option.match(Option.fromNullable(slack.current), {
    onNone: () => [],
    onSome: (row) => Array.filter(partnerChannels(row), isOffered),
  });

export const partnerCirclesReady = (slack: SlackWorld, connectChannelIds: readonly string[]) =>
  circlesReady(offeredPartners(slack), connectChannelIds);

export const confirmPartnersInto = (slack: SlackWorld, connectChannelIds: readonly string[]) => {
  const offered = HashSet.fromIterable(Array.map(offeredPartners(slack), ({ id }) => id));
  const chosen = HashSet.fromIterable(connectChannelIds);
  const connects = (id: string) => HashSet.has(offered, id) && HashSet.has(chosen, id);

  for (const channel of slack.channels) {
    if (channel.sharedWithTeamIds.length > 0) {
      Object.assign(channel, { reconnectAfterImport: connects(channel.id) });
    }
  }

  if (slack.fields?.wizardStep === "partners") slack.patch({ wizardStep: "people" });

  return { connected: Array.filter(connectChannelIds, connects).length };
};

export const postPartnerInvites = (slack: SlackWorld, partnerChannelIds: readonly string[]) => {
  const postedAt = Date.now();

  return Array.filterMap(Array.dedupe(partnerChannelIds), (channelId) =>
    Array.findFirst(
      slack.channels,
      (channel) =>
        channel.id === channelId &&
        channel.reconnectAfterImport &&
        channel.connectInvitePostedAt === null,
    ).pipe(
      Option.map((channel) => {
        Object.assign(channel, { connectInvitePostedAt: postedAt });

        return { channelId, outcome: "posted" as const };
      }),
    ),
  );
};
