<script lang="ts">
  import CalendarPlus from "@lucide/svelte/icons/calendar-plus";
  import Phone from "@lucide/svelte/icons/phone";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, Dropdown, mergeProps, Tooltip } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import ScheduleCallDialog from "$lib/components/calls/ScheduleCallDialog.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { useCircleChatFlag } from "$lib/hooks/useCircleChatFlag.svelte";
  import { useDmCallStart } from "./dmCallStart.svelte";

  interface Props {
    partnerMemberId: string;
    partnerName: string;
  }

  const { partnerMemberId, partnerName }: Props = $props();

  const triggerId = $props.id();

  const flag = useCircleChatFlag();
  const dmStart = useDmCallStart();
  const openQuery = useZeroQuery(() =>
    flag.flagValue ? queries.calls.dmOpen({ partnerMemberId }) : undefined,
  );

  let menuOpen = $state(false);
  let scheduleOpen = $state(false);

  const openCall = $derived(openQuery.current);

  const start = () =>
    void dmStart.start({ partnerMemberId, openCallId: openCall?.id, source: "dm_header" });
</script>

{#if flag.flagValue}
  {#if openCall}
    <Button
      variant="outline"
      class="h-8 shrink-0 gap-2 rounded-full px-3 text-[13px]"
      aria-label={m.calls_dm_join_call_label({ name: partnerName })}
      onclick={start}
    >
      <span
        class="size-1.5 shrink-0 rounded-full bg-brand-600 dark:bg-brand-300"
        aria-hidden="true"
      ></span>
      {m.calls_dm_join_call()}
    </Button>
  {:else}
    <Dropdown.Root bind:open={menuOpen}>
      <Dropdown.Trigger id={triggerId}>
        {#snippet child({ props: dropdownProps })}
          <Tooltip.Root delayDuration={700}>
            <Tooltip.Trigger id={triggerId}>
              {#snippet child({ props: tooltipProps })}
                <Button
                  {...mergeProps(tooltipProps, dropdownProps)}
                  variant="ghost"
                  class={cn(
                    "size-8 shrink-0 rounded-md p-0 text-muted-foreground hover:bg-muted/50 hover:text-foreground",
                    menuOpen && "bg-muted/50 text-foreground",
                  )}
                  aria-label={m.calls_dm_call_menu_label({ name: partnerName })}
                  disabled={dmStart.pending}
                >
                  <Phone class="size-4" />
                </Button>
              {/snippet}
            </Tooltip.Trigger>
            <Tooltip.Content class="bg-opacity-10 backdrop-blur-md backdrop-saturate-150">
              <p>{m.calls_dm_call()}</p>
            </Tooltip.Content>
          </Tooltip.Root>
        {/snippet}
      </Dropdown.Trigger>

      {#if menuOpen}
        <Dropdown.Content align="end" class="min-w-44">
          <Dropdown.Item disabled={dmStart.pending} onSelect={start}>
            <Phone class="mr-2" />
            {m.calls_dm_call_now()}
          </Dropdown.Item>
          <Dropdown.Item onSelect={() => (scheduleOpen = true)}>
            <CalendarPlus class="mr-2" />
            {m.calls_dm_schedule()}
          </Dropdown.Item>
        </Dropdown.Content>
      {/if}
    </Dropdown.Root>

    <ScheduleCallDialog bind:open={scheduleOpen} dm={{ partnerMemberId, partnerName }} />
  {/if}
{/if}
