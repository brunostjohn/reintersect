<script lang="ts">
  import AlarmClock from "@lucide/svelte/icons/alarm-clock";
  import BellOff from "@lucide/svelte/icons/bell-off";
  import Check from "@lucide/svelte/icons/check";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import Info from "@lucide/svelte/icons/info";
  import SquareArrowOutUpRight from "@lucide/svelte/icons/square-arrow-out-up-right";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, Dropdown } from "@reintersect/ui";

  interface Props {
    labelled?: boolean;
    ondone: () => void;
    onsnooze: () => void;
    onmute: () => void;
    onwhy: () => void;
    class?: string;
  }

  const { labelled = false, ondone, onsnooze, onmute, onwhy, class: className }: Props = $props();

  const iconButtonClass = $derived(
    cn("rounded-full text-muted-foreground hover:text-foreground", labelled ? "size-7" : "size-6"),
  );
  const glyphClass = $derived(labelled ? "size-4" : "size-3.5");
  const SNOOZES = [
    () => m.notifications_lab_snooze_later_today(),
    () => m.notifications_lab_snooze_tomorrow(),
    () => m.notifications_lab_snooze_next_week(),
    () => m.notifications_lab_snooze_until_reply(),
  ];
</script>

<div class={cn("flex items-center gap-0.5", className)}>
  {#if labelled}
    <Button
      variant="ghost"
      size="sm"
      class="h-7 gap-1.5 rounded-full px-2 text-[13px] text-muted-foreground hover:text-foreground @[26rem]/stack:px-2.5"
      aria-label={m.common_actions_done()}
      onclick={ondone}
    >
      <Check class="size-3.5" aria-hidden="true" />
      <span class="hidden @[26rem]/stack:inline">{m.common_actions_done()}</span>
    </Button>
  {:else}
    <Button
      variant="ghost"
      size="icon"
      class={iconButtonClass}
      aria-label={m.common_actions_done()}
      onclick={ondone}
    >
      <Check class={glyphClass} />
    </Button>
  {/if}

  <Dropdown.Root>
    <Dropdown.Trigger>
      {#snippet child({ props })}
        <Button
          {...props}
          variant="ghost"
          size="icon"
          class={iconButtonClass}
          aria-label={m.notifications_lab_action_snooze()}
        >
          <AlarmClock class={glyphClass} />
        </Button>
      {/snippet}
    </Dropdown.Trigger>
    <Dropdown.Content align="end" class="w-52">
      {#each SNOOZES as label, index (index)}
        <Dropdown.Item onclick={onsnooze}>{label()}</Dropdown.Item>
      {/each}
    </Dropdown.Content>
  </Dropdown.Root>

  <Dropdown.Root>
    <Dropdown.Trigger>
      {#snippet child({ props })}
        <Button
          {...props}
          variant="ghost"
          size="icon"
          class={iconButtonClass}
          aria-label={m.notifications_lab_action_more()}
        >
          <Ellipsis class={glyphClass} />
        </Button>
      {/snippet}
    </Dropdown.Trigger>
    <Dropdown.Content align="end" class="w-60">
      <Dropdown.Item>
        <SquareArrowOutUpRight class="size-3.5" />
        {m.notifications_lab_action_open()}
      </Dropdown.Item>
      <Dropdown.Item onclick={onwhy}>
        <Info class="size-3.5" />
        {m.notifications_lab_action_why()}
      </Dropdown.Item>
      <Dropdown.Item onclick={onmute}>
        <BellOff class="size-3.5" />
        {m.notifications_lab_action_mute()}
      </Dropdown.Item>
    </Dropdown.Content>
  </Dropdown.Root>
</div>
