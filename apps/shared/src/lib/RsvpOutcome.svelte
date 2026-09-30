<script lang="ts">
  import type { RsvpCalendarLinks, RsvpChoice } from "$lib/rsvp";
  import { m } from "@reintersect/copy/messages";
  import RsvpCalendar from "./RsvpCalendar.svelte";

  const ANSWER_TITLES = {
    going: m.calls_rsvp_recorded_going(),
    maybe: m.calls_rsvp_recorded_maybe(),
    declined: m.calls_rsvp_recorded_declined(),
  } satisfies Record<RsvpChoice, string>;

  interface Props {
    answer: RsvpChoice | null;
    failed: boolean;
    joinUrl: string;
    calendar: RsvpCalendarLinks | null;
  }

  const { answer, failed, joinUrl, calendar }: Props = $props();

  const attending = $derived(answer === "going" || answer === "maybe");
</script>

<div class="mt-6 flex flex-col items-start">
  <div class="flex flex-col items-start" aria-live="polite">
    {#if failed}
      <p class="text-sm text-red-700 [text-wrap:pretty] dark:text-red-300">
        {m.calls_rsvp_save_failed()}
      </p>
    {:else if answer !== null}
      <p class="text-lg font-semibold text-foreground">{ANSWER_TITLES[answer]}</p>
      <p class="mt-1 text-sm text-muted-foreground [text-wrap:pretty]">
        {m.calls_rsvp_change_hint()}
      </p>
    {/if}
  </div>

  {#if attending}
    <div class="mt-3 flex flex-wrap items-start gap-x-6">
      <a
        href={joinUrl}
        class="inline-flex min-h-9 items-center rounded-sm text-sm font-medium text-brand-600 underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:text-brand-300"
      >
        {m.calls_rsvp_call_page()}
      </a>
      {#if calendar !== null}
        <RsvpCalendar {calendar} quiet={false} />
      {/if}
    </div>
  {:else if answer === null && calendar !== null}
    <RsvpCalendar {calendar} quiet />
  {/if}
</div>
