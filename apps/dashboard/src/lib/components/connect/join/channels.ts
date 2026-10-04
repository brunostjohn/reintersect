import type { SlackInstallChannel } from "./types";
import { Array, Order } from "effect";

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
