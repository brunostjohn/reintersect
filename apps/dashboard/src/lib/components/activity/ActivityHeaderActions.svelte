<script lang="ts">
  import type { ActivityVerb } from "@reintersect/effect/schema";
  import type { ActivityEntry, ActivitySnoozeChoice } from "./types";
  import AlarmClock from "@lucide/svelte/icons/alarm-clock";
  import Check from "@lucide/svelte/icons/check";
  import SquareArrowOutUpRight from "@lucide/svelte/icons/square-arrow-out-up-right";
  import { m } from "@reintersect/copy/messages";
  import { ACTIVITY_SNOOZE_MAX_MS } from "@reintersect/effect/schema";
  import { Button, DropdownContextMenu, IsPhone, mergeProps, Tooltip } from "@reintersect/ui";
  import WhenField from "$lib/components/time/WhenField.svelte";
  import { activityFullHref } from "./activityHref";
  import { SNOOZE_PRESETS, VERB_LABELS } from "./activityReasons";

  interface Props {
    entry: ActivityEntry;
    compact?: boolean;
    ondone: () => void;
    onsnooze: (choice: ActivitySnoozeChoice) => void;
  }

  const { entry, compact = false, ondone, onsnooze }: Props = $props();

  const phone = new IsPhone();

  let snoozeOpen = $state(false);

  const PAGE_VERBS: ReadonlySet<ActivityVerb> = new Set([
    "join",
    "callBack",
    "review",
    "retry",
    "reconnect",
    "readRecap",
    "sendRecap",
    "openSummary",
    "openApp",
  ]);
  const ICON_BASE = "shrink-0 rounded-full text-muted-foreground hover:text-foreground";
  const VERB = "h-7 shrink-0 rounded-md px-2.5 text-[13px] font-medium";

  const iconClass = $derived(`${compact ? "size-7" : "size-8"} ${ICON_BASE}`);
  const fullHref = $derived(activityFullHref(entry));
  const verb = $derived(
    entry.verb !== null && fullHref !== null && PAGE_VERBS.has(entry.verb) ? entry.verb : null,
  );
</script>

{#snippet iconTip(label: string)}
  <Tooltip.Content>{label}</Tooltip.Content>
{/snippet}

<div class="flex shrink-0 items-center gap-0.5" data-activity-actions="">
  {#if verb && fullHref}
    <Button size="sm" class="{VERB} me-0.5" href={fullHref}>{VERB_LABELS[verb]()}</Button>
  {/if}

  <Tooltip.Root>
    <Tooltip.Trigger>
      {#snippet child({ props })}
        <Button
          {...props}
          variant="ghost"
          size="icon"
          class={iconClass}
          aria-label={m.common_actions_done()}
          onclick={ondone}
        >
          <Check class="size-4" />
        </Button>
      {/snippet}
    </Tooltip.Trigger>
    {@render iconTip(m.common_actions_done())}
  </Tooltip.Root>

  <DropdownContextMenu.Root bind:dropdownOpen={snoozeOpen}>
    <DropdownContextMenu.Area class="flex" shouldOpen={() => false}>
      <DropdownContextMenu.Button>
        {#snippet child({ props: dropdownProps })}
          <Tooltip.Root disabled={snoozeOpen || phone.current}>
            <Tooltip.Trigger id={dropdownProps.id}>
              {#snippet child({ props: tooltipProps })}
                <Button
                  {...mergeProps(tooltipProps, dropdownProps)}
                  variant="ghost"
                  size="icon"
                  class={iconClass}
                  aria-label={m.activity_snooze()}
                >
                  <AlarmClock class="size-4" />
                </Button>
              {/snippet}
            </Tooltip.Trigger>
            {@render iconTip(m.activity_snooze())}
          </Tooltip.Root>
        {/snippet}
      </DropdownContextMenu.Button>
    </DropdownContextMenu.Area>
    <DropdownContextMenu.Content
      mobileAccessibleLabel={m.activity_snooze()}
      dropdownAlign="end"
      onCloseAutoFocus={(event) => {
        if (!phone.current) event.preventDefault();
      }}
    >
      <WhenField
        max={ACTIVITY_SNOOZE_MAX_MS}
        label={m.activity_snooze_input_label()}
        placeholder={m.activity_snooze_input_placeholder()}
        tooFar={m.activity_snooze_too_far()}
      >
        {#snippet pick({ untilMs, content })}
          <DropdownContextMenu.Item
            deferSelectUntilClosed
            onSelect={() => onsnooze({ source: "typed", until: untilMs })}
          >
            {@render content()}
          </DropdownContextMenu.Item>
        {/snippet}

        {#each SNOOZE_PRESETS as option (option.preset)}
          <DropdownContextMenu.Item
            deferSelectUntilClosed
            onSelect={() => onsnooze({ source: "preset", preset: option.preset })}
          >
            {option.label()}
          </DropdownContextMenu.Item>
        {/each}
      </WhenField>
    </DropdownContextMenu.Content>
  </DropdownContextMenu.Root>

  {#if !compact && fullHref}
    <Tooltip.Root>
      <Tooltip.Trigger>
        {#snippet child({ props })}
          <Button
            {...props}
            variant="ghost"
            size="icon"
            class={iconClass}
            href={fullHref}
            aria-label={m.activity_open_in_full()}
          >
            <SquareArrowOutUpRight class="size-4" />
          </Button>
        {/snippet}
      </Tooltip.Trigger>
      {@render iconTip(m.activity_open_in_full())}
    </Tooltip.Root>
  {/if}
</div>
