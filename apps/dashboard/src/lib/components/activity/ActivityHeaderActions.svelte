<script lang="ts">
  import type { ActivityVerb } from "@reintersect/effect/schema";
  import type { ActivityOpenTarget } from "./activityHref";
  import type { ActivityEntry, ActivitySnoozeChoice } from "./types";
  import AlarmClock from "@lucide/svelte/icons/alarm-clock";
  import Mail from "@lucide/svelte/icons/mail";
  import SquareArrowOutUpRight from "@lucide/svelte/icons/square-arrow-out-up-right";
  import Trash2 from "@lucide/svelte/icons/trash-2";
  import { m } from "@reintersect/copy/messages";
  import { ACTIVITY_SNOOZE_MAX_MS } from "@reintersect/effect/schema";
  import { Button, DropdownContextMenu, IsPhone, mergeProps, Tooltip } from "@reintersect/ui";
  import WhenField from "$lib/components/time/WhenField.svelte";
  import { activityFullHref, hasDetailPaneAction } from "./activityHref";
  import { ACTIVITY_SNOOZE_PRESETS, VERB_LABELS } from "./activityReasons";

  interface Props {
    entry: ActivityEntry;
    open: ActivityOpenTarget | null;
    compact?: boolean;
    onmarkunread: () => void;
    ondelete: () => void;
    onsnooze: (choice: ActivitySnoozeChoice) => void;
  }

  const { entry, open, compact = false, onmarkunread, ondelete, onsnooze }: Props = $props();

  interface IconAction {
    readonly label: string;
    readonly icon: typeof Mail;
    readonly disabled?: boolean;
    readonly onclick: () => void;
  }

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
    entry.verb !== null &&
      fullHref !== null &&
      PAGE_VERBS.has(entry.verb) &&
      !hasDetailPaneAction(entry)
      ? entry.verb
      : null,
  );
</script>

{#snippet iconTip(label: string)}
  <Tooltip.Content>{label}</Tooltip.Content>
{/snippet}

{#snippet iconButton({ label, icon: Icon, disabled = false, onclick }: IconAction)}
  <Tooltip.Root disabled={phone.current}>
    <Tooltip.Trigger>
      {#snippet child({ props })}
        <Button
          {...props}
          variant="ghost"
          size="icon"
          class={iconClass}
          aria-label={label}
          {disabled}
          {onclick}
        >
          <Icon class="size-4" />
        </Button>
      {/snippet}
    </Tooltip.Trigger>
    {@render iconTip(label)}
  </Tooltip.Root>
{/snippet}

<div class="flex shrink-0 items-center gap-0.5" data-activity-actions="">
  {#if verb && fullHref}
    <Button size="sm" class="{VERB} me-0.5" href={fullHref}>{VERB_LABELS[verb]()}</Button>
  {/if}

  {#if open}
    <Tooltip.Root disabled={phone.current}>
      <Tooltip.Trigger>
        {#snippet child({ props })}
          <Button
            {...props}
            variant="ghost"
            size="icon"
            class={iconClass}
            href={open.href}
            aria-label={open.label}
            data-activity-open=""
          >
            <SquareArrowOutUpRight class="size-4" />
          </Button>
        {/snippet}
      </Tooltip.Trigger>
      {@render iconTip(open.label)}
    </Tooltip.Root>
    <span
      class="mx-1 h-4 w-px shrink-0 bg-border"
      aria-hidden="true"
      data-activity-open-divider=""
    ></span>
  {/if}

  {@render iconButton({
    label: m.activity_mark_unread(),
    icon: Mail,
    disabled: entry.unread || entry.deleted,
    onclick: onmarkunread,
  })}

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
                  aria-label={m.activity_snooze_conversation()}
                >
                  <AlarmClock class="size-4" />
                </Button>
              {/snippet}
            </Tooltip.Trigger>
            {@render iconTip(m.activity_snooze_conversation())}
          </Tooltip.Root>
        {/snippet}
      </DropdownContextMenu.Button>
    </DropdownContextMenu.Area>
    <DropdownContextMenu.Content
      mobileAccessibleLabel={m.activity_snooze_conversation()}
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

        {#each ACTIVITY_SNOOZE_PRESETS as option (option.preset)}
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

  {@render iconButton({
    label: m.activity_delete(),
    icon: Trash2,
    disabled: entry.deleted,
    onclick: ondelete,
  })}
</div>
