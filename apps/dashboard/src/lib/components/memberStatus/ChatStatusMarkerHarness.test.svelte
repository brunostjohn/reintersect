<script lang="ts">
  import { Tooltip } from "@reintersect/ui";
  import { setPresenceContext } from "$lib/presence";
  import ChatStatusMarker from "./ChatStatusMarker.svelte";
  import { chatStatusStoryPresence } from "./chatStatusStoryFixtures";

  interface Props {
    memberId: string;
    live: boolean;
    now: number;
  }

  const { memberId, live, now }: Props = $props();

  // svelte-ignore state_referenced_locally
  setPresenceContext(chatStatusStoryPresence(now));
</script>

<Tooltip.Provider delayDuration={0}>
  <p data-name-line="">
    <span>Name</span>
    <ChatStatusMarker {memberId} {live} />
  </p>
</Tooltip.Provider>
