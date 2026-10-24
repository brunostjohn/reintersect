<script lang="ts">
  import type { NotepadPlace, NoteRowActions } from "./types";
  import { queries } from "@reintersect/zero";
  import { Array, Option } from "effect";
  import { useZeroQuery } from "$lib/components/zero";
  import NoteRow from "./NoteRow.svelte";
  import { STORY_NOTEPAD_CIRCLES } from "./notepadStoryFixtures";
  import ScheduleRow from "./ScheduleRow.svelte";
  import { useScheduleStop } from "./scheduleStop.svelte";

  interface Props {
    kind: "note" | "routine" | "watch";
    id: string;
    teamId?: string;
    place?: NotepadPlace;
    editing?: boolean;
    pending?: boolean;
    actions: NoteRowActions;
    onStop: () => void;
  }

  const {
    kind,
    id,
    teamId = STORY_NOTEPAD_CIRCLES.launch.id,
    place = "circle",
    editing = false,
    pending = false,
    actions,
    onStop,
  }: Props = $props();

  const viewerTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const scheduleStop = useScheduleStop();

  const noteQuery = useZeroQuery(() =>
    kind === "note" ? queries.circleAgentNotepad.noteRow({ id }) : undefined,
  );
  const routinesQuery = useZeroQuery(() =>
    kind === "routine" ? queries.circleAgentNotepad.circleRoutines({ teamId }) : undefined,
  );
  const watchesQuery = useZeroQuery(() =>
    kind === "watch" ? queries.circleAgentNotepad.circleWatches({ teamId }) : undefined,
  );

  const routine = $derived(
    Option.getOrUndefined(Array.findFirst(routinesQuery.current ?? [], (row) => row.id === id)),
  );
  const watch = $derived(
    Option.getOrUndefined(Array.findFirst(watchesQuery.current ?? [], (row) => row.id === id)),
  );
</script>

<div class="w-[400px] max-w-full" data-notepad-row-story={kind}>
  {#if noteQuery.current}
    <NoteRow note={noteQuery.current} {place} {editing} {pending} {actions} />
  {:else if routine}
    <ScheduleRow
      schedule={{ kind: "routine", row: routine }}
      {viewerTimeZone}
      canStop={scheduleStop.canStop({ kind: "routine", row: routine })}
      {pending}
      {onStop}
    />
  {:else if watch}
    <ScheduleRow
      schedule={{ kind: "watch", row: watch }}
      {viewerTimeZone}
      canStop={scheduleStop.canStop({ kind: "watch", row: watch })}
      {pending}
      {onStop}
    />
  {/if}
</div>
