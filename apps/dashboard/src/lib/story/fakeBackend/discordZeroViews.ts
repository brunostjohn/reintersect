import type { StoryZeroView } from "$lib/components/agents/storyZero";
import type { ChatImportChannelRow } from "$lib/components/chatImport/types";
import type { FlowWorld } from "./world.svelte";
import { Array, Order, Predicate } from "effect";
import { COMPLETE } from "$lib/components/agents/storyZero";
import { LUMEN_WORKSPACE_MEMBERS } from "./discordFixtures";

type ZeroViewFor = (queryName: string | undefined, args: unknown) => StoryZeroView;

const NO_MEMBERS: typeof LUMEN_WORKSPACE_MEMBERS = [];

const ANNOUNCE_KINDS: ReadonlyArray<ChatImportChannelRow["kind"]> = ["text", "announcement"];

const announceOrder = Order.combine(
  Order.mapInput(
    Order.reverse(Order.boolean),
    (channel: ChatImportChannelRow) => channel.isGeneral,
  ),
  Order.mapInput(Order.string, (channel: ChatImportChannelRow) => channel.name),
);

const announceChannels = (world: FlowWorld) =>
  Array.sort(
    Array.filter(world.slack.channels, (channel) => Array.contains(ANNOUNCE_KINDS, channel.kind)),
    announceOrder,
  );

export const withDiscordViews =
  (world: FlowWorld, base: ZeroViewFor): ZeroViewFor =>
  (queryName, args) => {
    if (queryName === "chatImports.discordChannelsForAnnounce") {
      return { current: announceChannels(world), details: COMPLETE };
    }
    if (queryName === "orgs.memberPage") {
      const firstPage = Predicate.hasProperty(args, "start") && args.start === null;

      return { current: firstPage ? LUMEN_WORKSPACE_MEMBERS : NO_MEMBERS, details: COMPLETE };
    }

    return base(queryName, args);
  };
