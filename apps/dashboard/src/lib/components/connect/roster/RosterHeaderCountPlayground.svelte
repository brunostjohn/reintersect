<script lang="ts">
  import type { ConnectChatProvider } from "@reintersect/effect/schema";
  import { connectIdentity } from "@reintersect/connect-svelte/connectIdentity";
  import { setIsPhoneContext } from "@reintersect/ui";
  import CircleHeaderIdentity from "$lib/components/teams/CircleHeaderIdentity.svelte";
  import { storyChatPeer, storyOwnPeer } from "./rosterStoryFixtures";

  interface Props {
    provider?: ConnectChatProvider;
    rosterCount?: number;
    paused?: boolean;
    serverName?: string;
  }

  const {
    provider = "discord",
    rosterCount = 142,
    paused = false,
    serverName = "Acme",
  }: Props = $props();

  const connection = $derived(
    connectIdentity(
      storyOwnPeer([
        storyChatPeer({
          id: "peer-story-chat",
          provider,
          displayName: serverName,
          channelName: "general",
          rosterCount,
          status: paused ? "paused" : "active",
        }),
      ]),
    ),
  );

  setIsPhoneContext();
</script>

<main class="flex min-h-72 flex-col gap-4 bg-background px-4 py-6 text-foreground sm:px-6">
  <div class="flex min-w-0 items-center pl-2 sm:min-h-8 sm:pl-3">
    <CircleHeaderIdentity
      slug="launch"
      emoji="🤝"
      name="Launch"
      external
      {connection}
      connectionSettled
      canManage
      {rosterCount}
      class="min-w-0 flex-1 sm:flex-initial"
    />
  </div>
</main>
