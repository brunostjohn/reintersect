<script lang="ts">
  import type { ComponentProps } from "svelte";
  import type { CallRoomView } from "$lib/components/calls/room/types";
  import { Tooltip } from "@reintersect/ui";
  import { provideTileNotes } from "$lib/components/calls/stage/live/tileNotes.svelte";
  import ParticipantTile from "./ParticipantTile.svelte";

  interface Props {
    tile: ComponentProps<typeof ParticipantTile>;
    room: Pick<CallRoomView, "moments" | "timelineOriginMs">;
  }

  const { tile, room }: Props = $props();

  provideTileNotes(() => room);
</script>

<Tooltip.Provider>
  <ParticipantTile {...tile} />
</Tooltip.Provider>
