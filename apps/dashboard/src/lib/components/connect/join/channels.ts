import type { ChosenChannelPlace, SlackInstallChannel } from "./types";
import { m } from "@reintersect/copy/messages";
import { Array, Match, Order } from "effect";
import { isForumLikeKind } from "./discordChannels";

const byMembershipThenName = Order.combine(
  Order.mapInput(Order.reverse(Order.boolean), (channel: SlackInstallChannel) => channel.isMember),
  Order.mapInput(Order.string, (channel: SlackInstallChannel) => channel.name.toLowerCase()),
);

export const pickerChannels = (channels: ReadonlyArray<SlackInstallChannel>, query: string) => {
  const needle = query.trim().replace(/^#/, "").toLowerCase();

  return Array.sort(
    Array.filter(channels, (channel) => channel.name.toLowerCase().includes(needle)),
    byMembershipThenName,
  );
};

export interface ChannelPickerDoneCopyOptions {
  readonly place: ChosenChannelPlace;
  readonly channel: string;
}

export const channelPickerDoneCopy = ({ place, channel }: ChannelPickerDoneCopyOptions) =>
  Match.value(place).pipe(
    Match.when({ provider: "slack" }, () => ({
      title: m.connect_join_done_title(),
      body: m.connect_join_done_body({ channel }),
      next: undefined,
      readOnlyHint: m.connect_join_done_read_only_hint(),
    })),
    Match.when({ provider: "discord" }, ({ kind }) =>
      isForumLikeKind(kind)
        ? {
            title: m.connect_discord_done_title(),
            body: m.connect_discord_done_body_forum({ channel }),
            next: m.connect_discord_done_next_forum(),
            readOnlyHint: m.connect_discord_done_read_only_hint(),
          }
        : {
            title: m.connect_discord_done_title(),
            body: m.connect_discord_done_body({ channel }),
            next: m.connect_discord_done_next(),
            readOnlyHint: m.connect_discord_done_read_only_hint(),
          },
    ),
    Match.exhaustive,
  );
