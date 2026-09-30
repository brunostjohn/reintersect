<script lang="ts">
  import type { CallMoment, CallParticipantView } from "$lib/components/calls/types";
  import { Button } from "@reintersect/ui";
  import { onMount } from "svelte";
  import { provideTileNotes } from "$lib/components/calls/stage/live/tileNotes.svelte";
  import CallStoryFrame from "$lib/components/calls/stories/CallStoryFrame.svelte";
  import { STORY_NOTE_MOMENT } from "$lib/components/calls/stories/liveFixtures";
  import ParticipantTile from "./ParticipantTile.svelte";

  interface Props {
    participant: CallParticipantView;
    size?: "grid" | "strip" | "spotlight";
    text?: string;
  }

  const { participant, size = "grid", text = STORY_NOTE_MOMENT.text }: Props = $props();

  let moments = $state.raw<readonly CallMoment[]>([]);

  const timelineOriginMs = Date.now() - STORY_NOTE_MOMENT.atMs;

  provideTileNotes(() => ({ moments, timelineOriginMs }));

  const noteAgain = () => {
    moments = [
      ...moments,
      {
        ...STORY_NOTE_MOMENT,
        id: `note-${moments.length}`,
        atMs: Date.now() - timelineOriginMs,
        participantIdentity: participant.identity,
        text,
      },
    ];
  };

  onMount(noteAgain);
</script>

<CallStoryFrame class="flex flex-col items-start gap-3 p-6">
  <ParticipantTile
    {participant}
    pinned={false}
    {size}
    onPin={() => undefined}
    class={size === "strip" ? "w-48" : "w-[480px]"}
  />
  <Button variant="outline" size="sm" class="h-7" onclick={noteAgain}>Note again</Button>
</CallStoryFrame>
