<script lang="ts">
  import type { ConnectChatProvider } from "@reintersect/effect/schema";
  import type { ChatRosterMember } from "./types.ts";
  import ExternalPersonAvatar from "@reintersect/connect-svelte/components/ExternalPersonAvatar";
  import { m } from "@reintersect/copy/messages";
  import { Schema } from "effect";
  import { COMPLETE, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import ChatRosterSidebar from "./ChatRosterSidebar.svelte";
  import {
    STORY_FROZEN_AT,
    STORY_LONG_NAME_MEMBERS,
    STORY_TEAM_ID,
    storyChatPeer,
    storyOwnPeer,
    storyRosterMembers,
  } from "./rosterStoryFixtures";

  type SidebarStoryState =
    | "populated"
    | "few"
    | "long-names"
    | "many"
    | "loading"
    | "empty"
    | "frozen";

  interface Props {
    state?: SidebarStoryState;
    provider?: ConnectChatProvider;
  }

  const { state: variant = "populated", provider = "discord" }: Props = $props();

  const CIRCLE_MEMBERS = ["Bruno St John", "Fabia Becaus", "Austin Doyle"];
  const POPULATED = storyRosterMembers(14);
  const FEW = storyRosterMembers(5);
  const MANY = storyRosterMembers(1000);

  const members = $derived.by((): ReadonlyArray<ChatRosterMember> => {
    if (variant === "many") return MANY;
    if (variant === "few") return FEW;
    if (variant === "long-names") return STORY_LONG_NAME_MEMBERS;
    if (variant === "empty") return [];

    return POPULATED;
  });

  const chatPeer = $derived(
    storyChatPeer({
      id: "peer-story-sidebar-chat",
      provider,
      displayName:
        variant === "long-names" ? "Acme Robotics Worldwide Partner Community Server" : "Acme",
      channelName: "partners",
      rosterCount: members.length,
      status: variant === "frozen" ? "disconnected" : "active",
      frozenAt: variant === "frozen" ? STORY_FROZEN_AT : null,
    }),
  );
  const ownPeer = $derived(storyOwnPeer([chatPeer]));

  const isRosterArgs = Schema.is(Schema.Struct({ limit: Schema.Number }));

  const rosterView = (args: unknown) => {
    if (variant === "loading") return { current: [], details: UNKNOWN };
    if (!isRosterArgs(args)) return { current: [], details: COMPLETE };

    return { current: members.slice(0, args.limit), details: COMPLETE };
  };

  setStoryZero((queryName, args) => {
    if (queryName === "connect.forCircle") return { current: ownPeer, details: COMPLETE };
    if (queryName === "connect.roster") return rosterView(args);

    return { current: undefined, details: COMPLETE };
  });
</script>

<main class="min-h-screen bg-background px-4 py-8 text-foreground sm:px-10">
  <aside class="w-full sm:w-[260px]">
    <p class="mb-3 text-xs font-semibold uppercase tracking-[0.06em] text-muted-foreground">
      {m.common_labels_members()}
    </p>
    <ul class="flex w-full flex-col gap-1">
      {#each CIRCLE_MEMBERS as name (name)}
        <li class="flex min-w-0 items-center gap-2.5 px-1 py-1">
          <ExternalPersonAvatar id={name} {name} sizes="24px" class="size-6 shrink-0" />
          <p class="min-w-0 truncate text-sm">{name}</p>
        </li>
      {/each}
    </ul>

    <ChatRosterSidebar teamId={STORY_TEAM_ID} slug="acme-partners" />
  </aside>
</main>
