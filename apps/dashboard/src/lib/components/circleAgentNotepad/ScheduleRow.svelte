<script lang="ts">
  import type { NotepadSchedule } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { userDisplayName } from "@reintersect/effect/clientUtils";
  import { Button, cn } from "@reintersect/ui";
  import { Array, Match, Option, Predicate } from "effect";
  import { pastTimeLabel, routineNextRunLabel, routineScheduleLabel } from "./notepadLabels";

  interface Props {
    schedule: NotepadSchedule;
    viewerTimeZone: string;
    canStop: boolean;
    pending: boolean;
    onStop: () => void;
    class?: string;
  }

  const { schedule, viewerTimeZone, canStop, pending, onStop, class: className }: Props = $props();

  const id = $props.id();

  const row = $derived(schedule.row);
  const paused = $derived(row.status === "paused");
  const setUpBy = $derived(
    row.createdByMember
      ? m.circle_agent_notepad_set_up_by({ name: userDisplayName(row.createdByMember.user) })
      : m.circle_agent_notepad_set_up_by_former(),
  );
  const details = $derived(
    Match.value(schedule).pipe(
      Match.discriminatorsExhaustive("kind")({
        routine: ({ row: routine }) => ({
          title: routine.title,
          cadence: routineScheduleLabel({ routine, viewerTimeZone }),
          timing: paused
            ? m.circle_agent_notepad_routine_paused()
            : Option.getOrUndefined(routineNextRunLabel(routine)),
          stop: m.circle_agent_notepad_stop_routine(),
        }),
        watch: ({ row: watch }) => ({
          title: watch.topic,
          cadence: m.circle_agent_notepad_watch_scope(),
          timing: Option.match(Option.fromNullable(watch.lastHitAt), {
            onNone: () => m.circle_agent_notepad_watch_never(),
            onSome: (at) =>
              m.circle_agent_notepad_watch_last_hit({
                time: pastTimeLabel({ at, now: Date.now() }),
              }),
          }),
          stop: m.circle_agent_notepad_stop_watch(),
        }),
      }),
    ),
  );
  const meta = $derived(
    Array.filter([details.cadence, details.timing, setUpBy], Predicate.isNotUndefined),
  );
</script>

<div
  class={cn("flex items-center gap-3", className)}
  data-notepad-schedule={row.id}
  data-notepad-schedule-kind={schedule.kind}
  data-paused={paused ? "" : undefined}
>
  <div class="min-w-0 flex-1">
    <p id="{id}-title" class="truncate text-[13px] font-medium leading-5 text-foreground">
      {details.title}
    </p>
    <p class="mt-0.5 flex flex-wrap items-center gap-x-1 text-xs leading-5 text-muted-foreground">
      {#each meta as item, index (index)}
        {#if index > 0}
          <span aria-hidden="true">·</span>
        {/if}
        <span>{item}</span>
      {/each}
    </p>
  </div>

  {#if canStop}
    <Button
      variant="ghost"
      size="sm"
      class="h-8 shrink-0 px-2.5 text-[13px] text-muted-foreground hover:text-foreground"
      aria-describedby="{id}-title"
      disabled={pending}
      onclick={onStop}
    >
      {details.stop}
    </Button>
  {/if}
</div>
