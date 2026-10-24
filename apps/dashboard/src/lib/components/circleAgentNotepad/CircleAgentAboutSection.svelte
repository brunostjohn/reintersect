<script module lang="ts">
  const SURFACE = "about_panel";
  const SCHEDULE_PREVIEW_LIMIT = 5;
</script>

<script lang="ts">
  import type { CircleAgentAboutState } from "./circleAgentAbout.svelte";
  import type { NotepadSchedule } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { mutators } from "@reintersect/zero";
  import { Array } from "effect";
  import AboutSection from "$lib/components/circleAbout/AboutSection.svelte";
  import { useZeroMutation } from "$lib/components/zero";
  import ScheduleRow from "./ScheduleRow.svelte";
  import { useScheduleStop } from "./scheduleStop.svelte";

  interface Props {
    about: CircleAgentAboutState;
    teamId: string;
  }

  const { about, teamId }: Props = $props();

  const id = $props.id();
  const viewerTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const scheduleStop = useScheduleStop();

  const cancelRoutine = useZeroMutation(() => ({
    mutator: mutators.circleAgentNotepad.cancelRoutine,
    key: ({ id: routineId }) => routineId,
    errorMessage: m.circle_agent_notepad_stop_failed(),
  }));
  const cancelWatch = useZeroMutation(() => ({
    mutator: mutators.circleAgentNotepad.cancelWatch,
    key: ({ id: watchId }) => watchId,
    errorMessage: m.circle_agent_notepad_stop_failed(),
  }));

  let expandedFor = $state<string>();

  const expanded = $derived(expandedFor === teamId);
  const overflows = $derived(about.schedules.length > SCHEDULE_PREVIEW_LIMIT);
  const shown = $derived(
    expanded ? about.schedules : Array.take(about.schedules, SCHEDULE_PREVIEW_LIMIT),
  );

  const isStopping = ({ kind, row }: NotepadSchedule) =>
    kind === "routine" ? cancelRoutine.isPendingFor(row.id) : cancelWatch.isPendingFor(row.id);

  const stop = ({ kind, row }: NotepadSchedule) => {
    if (kind === "routine") void cancelRoutine.mutate({ id: row.id, surface: SURFACE });
    else void cancelWatch.mutate({ id: row.id, surface: SURFACE });
  };
</script>

{#if about.schedules.length > 0 || about.schedulesFailed}
  <AboutSection
    name="schedules"
    label={m.circle_agent_notepad_schedules_title()}
    count={about.schedules.length}
  >
    {#if about.schedulesFailed}
      <p class="text-[13px] leading-5 text-muted-foreground" role="alert">
        {m.circle_agent_notepad_schedules_load_failed()}
      </p>
    {:else}
      <ul
        id="{id}-list"
        class="flex flex-col"
        aria-label={m.circle_agent_notepad_schedules_title()}
      >
        {#each shown as schedule (`${schedule.kind}-${schedule.row.id}`)}
          <li class="min-w-0">
            <ScheduleRow
              {schedule}
              {viewerTimeZone}
              canStop={scheduleStop.canStop(schedule)}
              pending={isStopping(schedule)}
              onStop={() => stop(schedule)}
              class="py-1.5"
            />
          </li>
        {/each}
      </ul>

      {#if overflows}
        <button
          type="button"
          class="-ml-2 flex h-8 w-fit items-center rounded-md px-2 text-[13px] text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-expanded={expanded}
          aria-controls="{id}-list"
          data-circle-about-all-schedules=""
          onclick={() => (expandedFor = expanded ? undefined : teamId)}
        >
          {expanded ? m.common_actions_show_fewer() : m.circle_agent_notepad_see_all()}
        </button>
      {/if}
    {/if}
  </AboutSection>
{/if}
