<script lang="ts">
  import type { LabPrimaryAction, LabStack } from "$lib/components/notificationsLab/types";
  import AlarmClock from "@lucide/svelte/icons/alarm-clock";
  import Check from "@lucide/svelte/icons/check";
  import SquareArrowOutUpRight from "@lucide/svelte/icons/square-arrow-out-up-right";
  import { m } from "@reintersect/copy/messages";
  import { Button, Dropdown, Tooltip } from "@reintersect/ui";
  import { PRIMARY_LABELS } from "$lib/components/notificationsLab/reasons";

  interface Props {
    stack: LabStack;
    compact?: boolean;
    onact: () => void;
    onsnooze: () => void;
  }

  const { stack, compact = false, onact, onsnooze }: Props = $props();

  const HEADER_VERBS: ReadonlySet<LabPrimaryAction> = new Set([
    "answer",
    "join",
    "review",
    "retry",
    "reconnect",
    "markDone",
    "nudge",
  ]);
  const SNOOZES = [
    () => m.notifications_lab_snooze_later_today(),
    () => m.notifications_lab_snooze_tomorrow(),
    () => m.notifications_lab_snooze_next_week(),
    () => m.notifications_lab_snooze_until_reply(),
  ];
  const ICON_BASE = "shrink-0 rounded-full text-muted-foreground hover:text-foreground";
  const VERB = "h-7 shrink-0 rounded-md px-2.5 text-[13px] font-medium";

  const iconClass = $derived(`${compact ? "size-7" : "size-8"} ${ICON_BASE}`);
  const inThread = $derived(stack.subject.kind === "conversation" || stack.subject.kind === "dm");
  const approves = $derived(stack.subject.kind === "agentChat" && stack.primary === "approve");
  const verb = $derived(
    !inThread && stack.primary !== null && HEADER_VERBS.has(stack.primary) ? stack.primary : null,
  );
</script>

{#snippet iconButton(label: string, Icon: typeof Check, onclick?: () => void)}
  <Tooltip.Root>
    <Tooltip.Trigger>
      {#snippet child({ props })}
        <Button
          {...props}
          variant="ghost"
          size="icon"
          class={iconClass}
          aria-label={label}
          {onclick}
        >
          <Icon class="size-4" />
        </Button>
      {/snippet}
    </Tooltip.Trigger>
    <Tooltip.Content>{label}</Tooltip.Content>
  </Tooltip.Root>
{/snippet}

<div class="flex shrink-0 items-center gap-0.5" data-activity-actions="">
  {#if approves}
    <Button size="sm" class={VERB} onclick={onact}>{PRIMARY_LABELS.approve()}</Button>
    <Button
      variant="ghost"
      size="sm"
      class="{VERB} me-0.5 text-muted-foreground hover:text-foreground"
      onclick={onact}
    >
      {m.notifications_lab_action_deny()}
    </Button>
  {:else if verb}
    <Button size="sm" class="{VERB} me-0.5" onclick={onact}>{PRIMARY_LABELS[verb]()}</Button>
  {/if}

  {@render iconButton(m.common_actions_done(), Check, onact)}

  <Dropdown.Root>
    <Dropdown.Trigger>
      {#snippet child({ props })}
        <Button
          {...props}
          variant="ghost"
          size="icon"
          class={iconClass}
          aria-label={m.notifications_lab_action_snooze()}
        >
          <AlarmClock class="size-4" />
        </Button>
      {/snippet}
    </Dropdown.Trigger>
    <Dropdown.Content align="end" class="w-52">
      {#each SNOOZES as label, index (index)}
        <Dropdown.Item onclick={onsnooze}>{label()}</Dropdown.Item>
      {/each}
    </Dropdown.Content>
  </Dropdown.Root>

  {#if !compact}
    {@render iconButton(m.notifications_lab_v2_open_in_full(), SquareArrowOutUpRight)}
  {/if}
</div>
