<script lang="ts">
  import type { ConnectChatProvider } from "@reintersect/effect/schema";
  import type { ChatRosterMember } from "./types.ts";
  import { Schema } from "effect";
  import { COMPLETE, ERRORED, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import ChatRosterSections from "./ChatRosterSections.svelte";
  import {
    STORY_FROZEN_AT,
    STORY_LONG_NAME_MEMBERS,
    STORY_SYNCED_AT,
    STORY_TEAM_ID,
    storyChatPeer,
    storyOwnPeer,
    storyRosterMembers,
  } from "./rosterStoryFixtures";

  type RosterStoryState =
    | "populated"
    | "loading"
    | "error"
    | "empty"
    | "syncing"
    | "frozen"
    | "long-names"
    | "thousand"
    | "frozen-beside-live";

  interface Props {
    state?: RosterStoryState;
    provider?: ConnectChatProvider;
  }

  const { state: variant = "populated", provider = "discord" }: Props = $props();

  const POPULATED = storyRosterMembers(14);
  const THOUSAND = storyRosterMembers(1000);
  const FROZEN_SLACK = storyRosterMembers(6);

  const members = $derived.by((): ReadonlyArray<ChatRosterMember> => {
    if (variant === "thousand") return THOUSAND;
    if (variant === "long-names") return STORY_LONG_NAME_MEMBERS;
    if (variant === "empty" || variant === "syncing") return [];

    return POPULATED;
  });

  const livePeer = $derived(
    storyChatPeer({
      id: "peer-story-chat",
      provider,
      displayName:
        variant === "long-names" ? "Acme Robotics Worldwide Partner Community Server" : "Acme",
      channelName: "general",
      rosterCount: members.length,
      status: variant === "frozen" ? "disconnected" : "active",
      syncedAt: variant === "syncing" ? null : STORY_SYNCED_AT,
      frozenAt: variant === "frozen" ? STORY_FROZEN_AT : null,
    }),
  );
  const frozenSlack = storyChatPeer({
    id: "peer-story-old-slack",
    provider: "slack",
    displayName: "Rocicorp",
    channelName: "launch",
    rosterCount: FROZEN_SLACK.length,
    status: "disconnected",
    frozenAt: STORY_FROZEN_AT,
  });
  const ownPeer = $derived(
    storyOwnPeer(variant === "frozen-beside-live" ? [frozenSlack, livePeer] : [livePeer]),
  );

  const isRosterArgs = Schema.is(
    Schema.Struct({
      peerId: Schema.String,
      search: Schema.optional(Schema.String),
      limit: Schema.Number,
    }),
  );

  const rosterView = (args: unknown) => {
    if (variant === "loading") return { current: [], details: UNKNOWN };
    if (variant === "error") return { current: [], details: ERRORED };
    if (!isRosterArgs(args)) return { current: [], details: COMPLETE };

    const source = args.peerId === frozenSlack.id ? FROZEN_SLACK : members;
    const search = args.search?.toLocaleLowerCase();
    const matching = search
      ? source.filter(({ displayName }) => displayName.toLocaleLowerCase().includes(search))
      : source;

    return { current: matching.slice(0, args.limit), details: COMPLETE };
  };

  setStoryZero((queryName, args) => {
    if (queryName === "connect.forCircle") return { current: ownPeer, details: COMPLETE };
    if (queryName === "connect.roster") return rosterView(args);

    return { current: undefined, details: COMPLETE };
  });
</script>

<main class="min-h-screen bg-background px-4 py-8 text-foreground sm:px-10">
  <div class="mx-auto w-full max-w-[624px]">
    <ChatRosterSections teamId={STORY_TEAM_ID} />
  </div>
</main>
