<script lang="ts">
  import type { FakeCallRoom } from "$lib/components/calls/stories/fakeCallRoom.svelte";
  import { setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import { flushSync } from "svelte";
  import StageLive from "./StageLive.svelte";

  interface Props {
    room: FakeCallRoom;
    onCatchUpShown: (lineCount: number) => void;
  }

  const { room, onCatchUpShown }: Props = $props();

  setIsPhoneContext();

  const comeBackThenSettle = () => {
    room.comeBack();
    flushSync();
  };
</script>

<svelte:document onpointerdowncapture={comeBackThenSettle} />

<Tooltip.Provider>
  <StageLive
    {room}
    enabled={true}
    rewindOpen={false}
    onEchoOpened={() => undefined}
    {onCatchUpShown}
  >
    {#snippet notices()}
      <span hidden></span>
    {/snippet}
  </StageLive>
</Tooltip.Provider>
