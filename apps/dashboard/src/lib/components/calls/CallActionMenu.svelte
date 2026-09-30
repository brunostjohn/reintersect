<script lang="ts">
  import type { CallIntentState } from "./callIntent.svelte";
  import CalendarClock from "@lucide/svelte/icons/calendar-clock";
  import CalendarPlus from "@lucide/svelte/icons/calendar-plus";
  import Link from "@lucide/svelte/icons/link";
  import Phone from "@lucide/svelte/icons/phone";
  import { m } from "@reintersect/copy/messages";
  import { Dropdown } from "@reintersect/ui";
  import { formatScheduledPhrase } from "./callFormat";

  interface Props {
    intent: CallIntentState;
    align?: "start" | "center" | "end";
  }

  const { intent, align = "start" }: Props = $props();

  const calls = $derived(intent.calls);
  const primary = $derived(calls.primary);
  const upcoming = $derived(
    calls.liveCall === undefined && calls.joinableScheduled === undefined
      ? calls.nextScheduled
      : undefined,
  );
</script>

<Dropdown.Content {align} class="min-w-52">
  <Dropdown.Item
    disabled={!intent.ready || intent.pending}
    onSelect={() => void intent.request({ skipPreview: false })}
  >
    <Phone class="mr-2" />
    {intent.label}
  </Dropdown.Item>

  {#if intent.schedule}
    <Dropdown.Item onSelect={intent.schedule}>
      <CalendarPlus class="mr-2" />
      {m.calls_action_schedule()}
    </Dropdown.Item>
  {/if}

  {#if primary || upcoming}
    <Dropdown.Separator />
  {/if}

  {#if primary}
    <Dropdown.Item onSelect={() => void calls.copyLink(primary, "menu")}>
      <Link class="mr-2" />
      {m.calls_action_copy_join_link()}
    </Dropdown.Item>
  {/if}

  {#if upcoming?.scheduledFor}
    <Dropdown.Item disabled>
      <CalendarClock class="mr-2" />
      <span class="tabular-nums">
        {formatScheduledPhrase({ scheduledFor: upcoming.scheduledFor, nowMs: calls.nowMs })}
      </span>
    </Dropdown.Item>
  {/if}
</Dropdown.Content>
