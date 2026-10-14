<script lang="ts">
  import type { ConnectChatProvider } from "@reintersect/effect/schema";
  import type { StoryRosterRows } from "./rosterStoryFixtures";
  import type { ChatRosterMember } from "./types.ts";
  import { Schema } from "effect";
  import { COMPLETE, setStoryZero } from "$lib/components/agents/storyZero";
  import ChatRosterSections from "./ChatRosterSections.svelte";
  import {
    STORY_FROZEN_AT,
    STORY_LONG_NAME_MEMBERS,
    STORY_SYNCED_AT,
    STORY_TEAM_ID,
    storyChatPeer,
    storyOwnPeer,
    storyRosterList,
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
    | "three-thousand"
    | "frozen-beside-live";

  interface Props {
    state?: RosterStoryState;
    provider?: ConnectChatProvider;
  }

  const { state: variant = "populated", provider = "discord" }: Props = $props();

  const POPULATED = storyRosterMembers(14);
  const THREE_THOUSAND = storyRosterMembers(3000);
  const FROZEN_SLACK = storyRosterMembers(6);

  const members = $derived.by((): ReadonlyArray<ChatRosterMember> => {
    if (variant === "three-thousand") return THREE_THOUSAND;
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

  const rows = $derived.by((): StoryRosterRows => {
    if (variant === "loading") return "loading";
    if (variant === "error") return "error";

    return members;
  });
  const liveList = $derived(storyRosterList(rows));
  const frozenList = storyRosterList(FROZEN_SLACK);

  const isFrozenPeer = Schema.is(Schema.Struct({ peerId: Schema.Literal(frozenSlack.id) }));
  const listFor = (args: unknown) => (isFrozenPeer(args) ? frozenList : liveList);

  setStoryZero((queryName, args) => {
    if (queryName === "connect.forCircle") return { current: ownPeer, details: COMPLETE };
    if (queryName === "connect.rosterPage") return listFor(args).page(args);
    if (queryName === "connect.rosterMember") return listFor(args).single(args);

    return { current: undefined, details: COMPLETE };
  });
</script>

<main class="min-h-screen bg-background px-4 py-8 text-foreground sm:px-10">
  <div class="mx-auto w-full max-w-[624px]">
    <ChatRosterSections teamId={STORY_TEAM_ID} />
  </div>
</main>
