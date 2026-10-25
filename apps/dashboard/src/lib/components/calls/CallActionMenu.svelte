<script lang="ts">
  import type { CallMenuModel } from "./types";
  import CalendarClock from "@lucide/svelte/icons/calendar-clock";
  import CalendarPlus from "@lucide/svelte/icons/calendar-plus";
  import Link from "@lucide/svelte/icons/link";
  import Phone from "@lucide/svelte/icons/phone";
  import PhoneCall from "@lucide/svelte/icons/phone-call";
  import { m } from "@reintersect/copy/messages";
  import { Dropdown } from "@reintersect/ui";
  import { formatScheduledPhrase } from "./callFormat";

  interface Props {
    intent: CallMenuModel;
    align?: "start" | "center" | "end";
  }

  const { intent, align = "start" }: Props = $props();
</script>

<Dropdown.Content {align} class="min-w-52">
  <Dropdown.Item
    disabled={!intent.ready || intent.pending}
    onSelect={() => void intent.request({ skipPreview: false })}
  >
    {#if intent.live}
      <PhoneCall class="mr-2" />
      <span class="tabular-nums">{intent.label}</span>
    {:else}
      <Phone class="mr-2" />
      {intent.label}
    {/if}
  </Dropdown.Item>

  {#if intent.startNew}
    <Dropdown.Item disabled={intent.pending} onSelect={intent.startNew}>
      <Phone class="mr-2" />
      {m.calls_action_start()}
    </Dropdown.Item>
  {/if}

  {#if intent.schedule}
    <Dropdown.Item onSelect={intent.schedule}>
      <CalendarPlus class="mr-2" />
      {m.calls_action_schedule()}
    </Dropdown.Item>
  {/if}

  {#if intent.copyLink || intent.upcomingAt !== null}
    <Dropdown.Separator />
  {/if}

  {#if intent.copyLink}
    <Dropdown.Item onSelect={intent.copyLink}>
      <Link class="mr-2" />
      {m.calls_action_copy_join_link()}
    </Dropdown.Item>
  {/if}

  {#if intent.upcomingAt !== null}
    <Dropdown.Item disabled>
      <CalendarClock class="mr-2" />
      <span class="tabular-nums">
        {formatScheduledPhrase({ scheduledFor: intent.upcomingAt, nowMs: intent.nowMs })}
      </span>
    </Dropdown.Item>
  {/if}
</Dropdown.Content>
