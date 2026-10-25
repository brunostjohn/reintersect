<script lang="ts">
  import type { CallEndControl } from "./types";
  import ChevronUp from "@lucide/svelte/icons/chevron-up";
  import Coffee from "@lucide/svelte/icons/coffee";
  import LogOut from "@lucide/svelte/icons/log-out";
  import PhoneOff from "@lucide/svelte/icons/phone-off";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, Dropdown, mergeProps, Tooltip } from "@reintersect/ui";
  import { useCallNoun } from "$lib/components/calls/callNoun.svelte";
  import Shortcut from "$lib/components/Shortcut.svelte";
  import CallSpinner from "./CallSpinner.svelte";
  import ControlSheet from "./ControlSheet.svelte";
  import ControlSheetRow from "./ControlSheetRow.svelte";
  import { SHEET_SEPARATOR } from "./controlStyles";

  interface Props {
    end: CallEndControl;
    compact?: boolean;
    onLeave: () => void;
    onEnd: () => void;
    onStepOut?: () => void;
  }

  const { end, compact = false, onLeave, onEnd, onStepOut }: Props = $props();

  const callNoun = useCallNoun();

  let handingOff = $state(false);

  const compactMenu = $derived(!end.primary && (end.offered || onStepOut !== undefined));

  const stepOut = () => {
    handingOff = true;
    onStepOut?.();
  };

  const keepFocusForPicker = (event: Event) => {
    if (handingOff) event.preventDefault();

    handingOff = false;
  };

  const DESTRUCTIVE_ITEM =
    "text-destructive data-[highlighted]:bg-destructive/10 data-[highlighted]:text-destructive dark:text-red-400 dark:data-[highlighted]:text-red-400";
  const CHEVRON_SEGMENT =
    "h-full w-9 rounded-l-none rounded-r-full pr-1 shadow-[inset_0_0_0_999px_rgb(0_0_0/0.14)] hover:bg-destructive hover:shadow-[inset_0_0_0_999px_rgb(0_0_0/0.24)] data-[state=open]:shadow-[inset_0_0_0_999px_rgb(0_0_0/0.24)]";
  const FIRST_LINE = "flex h-5 shrink-0 items-center";

  const primary = $derived.by(() => {
    if (!end.primary) {
      return {
        label: m.calls_stage_leave(),
        hint: m.calls_stage_leave_the_call({ noun: callNoun() }),
        onclick: onLeave,
      };
    }
    if (end.alone) {
      return {
        label: m.calls_stage_end_call({ noun: callNoun() }),
        hint: m.calls_stage_end_the_call({ noun: callNoun() }),
        onclick: onEnd,
      };
    }

    return {
      label: m.calls_stage_end_for_everyone(),
      hint: m.calls_stage_end_the_call_for_everyone({ noun: callNoun() }),
      onclick: onEnd,
    };
  });
</script>

{#snippet primaryButton(props: Record<string, unknown>)}
  <Button
    {...props}
    variant="destructive"
    aria-label={primary.hint}
    aria-busy={end.pending || undefined}
    disabled={end.pending}
    class={compact
      ? "size-10 rounded-full p-0"
      : "h-full gap-2 rounded-l-full rounded-r-none pl-6 pr-4"}
  >
    {#if end.pending}
      <CallSpinner class={compact ? undefined : "size-5 [&_svg]:!size-5"} />
    {:else}
      <PhoneOff class={compact ? undefined : "!size-5"} />
    {/if}

    {#if !compact}
      <span>{primary.label}</span>
    {/if}
  </Button>
{/snippet}

{#snippet menuItems()}
  {#if onStepOut}
    <Dropdown.Item class="items-start gap-2" onSelect={stepOut}>
      <span class={FIRST_LINE}><Coffee /></span>
      <span class="flex flex-col">
        <span>{m.calls_away_step_out()}</span>
        <span class="text-muted-foreground">{m.calls_away_step_out_hint()}</span>
      </span>
      <span class={cn(FIRST_LINE, "ml-auto pl-4 max-md:hidden")}>
        <Shortcut meta shift keys="O" iconClass="!size-3" textClass="leading-none" />
      </span>
    </Dropdown.Item>

    <Dropdown.Separator />
  {/if}

  {#if end.primary}
    <Dropdown.Item class="items-start gap-2" onSelect={onLeave}>
      <span class={FIRST_LINE}><LogOut /></span>
      <span class="flex flex-col">
        <span>{m.calls_stage_leave()}</span>
        <span class="text-muted-foreground">{m.calls_stage_leave_hint()}</span>
      </span>
    </Dropdown.Item>
  {:else}
    <Dropdown.Item class="gap-2" onSelect={onLeave}>
      <LogOut />
      {m.calls_stage_leave()}
    </Dropdown.Item>

    {#if end.offered}
      <Dropdown.Item class={cn(DESTRUCTIVE_ITEM, "gap-2")} onSelect={onEnd}>
        <PhoneOff />
        {m.calls_stage_end_for_everyone()}
      </Dropdown.Item>
    {/if}
  {/if}
{/snippet}

{#snippet directPrimary()}
  <Tooltip.Root delayDuration={800}>
    <Tooltip.Trigger>
      {#snippet child({ props })}
        {@render primaryButton(mergeProps(props, { onclick: primary.onclick }))}
      {/snippet}
    </Tooltip.Trigger>
    <Tooltip.Content>{primary.hint}</Tooltip.Content>
  </Tooltip.Root>
{/snippet}

{#if !compact}
  <div class="flex h-12 items-stretch rounded-full shadow-md">
    {@render directPrimary()}

    <Dropdown.Root>
      <Dropdown.Trigger disabled={end.pending}>
        {#snippet child({ props })}
          <Button
            {...props}
            variant="destructive"
            size="icon"
            aria-label={m.calls_stage_leave_options()}
            class={CHEVRON_SEGMENT}
          >
            <ChevronUp class="!size-4" />
          </Button>
        {/snippet}
      </Dropdown.Trigger>

      <Dropdown.Content
        side="top"
        align="end"
        sideOffset={10}
        onCloseAutoFocus={keepFocusForPicker}
      >
        {@render menuItems()}
      </Dropdown.Content>
    </Dropdown.Root>
  </div>
{:else if compactMenu}
  <ControlSheet title={m.calls_stage_leave_options()}>
    {#snippet trigger(props: Record<string, unknown>)}
      {@render primaryButton(props)}
    {/snippet}

    {#snippet children(choose: (action: () => void) => void)}
      {#if onStepOut}
        <ControlSheetRow
          icon={Coffee}
          label={m.calls_away_step_out()}
          hint={m.calls_away_step_out_hint()}
          onclick={() => choose(onStepOut)}
        />
        <hr class={SHEET_SEPARATOR}>
      {/if}

      <ControlSheetRow
        icon={LogOut}
        label={m.calls_stage_leave()}
        onclick={() => choose(onLeave)}
      />

      {#if end.offered}
        <ControlSheetRow
          icon={PhoneOff}
          label={m.calls_stage_end_for_everyone()}
          destructive
          onclick={() => choose(onEnd)}
        />
      {/if}
    {/snippet}
  </ControlSheet>
{:else}
  {@render directPrimary()}
{/if}
