<script module lang="ts">
  import { cn } from "@reintersect/ui/utils";
  import { BLOCK_UI_CONTROL_CLASS } from "#svelte/nodes/blockUi/interactive/visual.ts";

  const TRIGGER_CLASS = cn(
    BLOCK_UI_CONTROL_CLASS,
    "h-auto justify-between gap-2 text-left focus:ring-offset-0 [&>svg]:size-3.5 [&>svg]:shrink-0",
  );
</script>

<script lang="ts">
  import type { SelectOption } from "@reintersect/tiptap/isomorphic/blockUi";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import { groupSelectOptions } from "@reintersect/tiptap/isomorphic/blockUiView";
  import * as Select from "@reintersect/ui/components/Select";
  import { Array } from "effect";
  import { openWhenLive, useBlockUiLive } from "#svelte/nodes/blockUi/frame/live.svelte.ts";
  import BlockUiLabel from "#svelte/nodes/blockUi/primitives/BlockUiLabel.svelte";
  import { MountWhileOpen } from "#svelte/nodes/blockUi/primitives/mountWhileOpen.svelte.ts";

  interface Props {
    id: string;
    options: ReadonlyArray<SelectOption>;
    value: string | null;
    valueLabel: string | undefined;
    placeholder: string;
    disabled: boolean;
    describedBy: string | undefined;
    invalid: boolean;
    onChange: (value: string) => void;
  }

  const {
    id,
    options,
    value,
    valueLabel,
    placeholder,
    disabled,
    describedBy,
    invalid,
    onChange,
  }: Props = $props();

  const live = useBlockUiLive();

  const listbox = new MountWhileOpen(live);

  const triggerAttrs = $derived({
    id,
    "aria-describedby": describedBy,
    "aria-invalid": invalid ? ("true" as const) : undefined,
  });
  const groups = $derived(groupSelectOptions(options));
  const items = $derived(
    Array.map(options, (option) => ({ value: option.value, label: option.label })),
  );
</script>

{#snippet face()}
  <div class={cn("min-w-0 flex-1", !valueLabel && "text-tone-neutral")}>
    <BlockUiLabel labelRole="option" text={valueLabel ?? placeholder} />
  </div>
{/snippet}

{#snippet item(option: SelectOption)}
  <Select.Item value={option.value} label={option.label} class="text-[13px]">
    <BlockUiLabel labelRole="option" text={option.label} class="min-w-0 flex-1" />
  </Select.Item>
{/snippet}

{#if live.current}
  <Select.Root
    type="single"
    value={value ?? ""}
    {items}
    {disabled}
    bind:open={listbox.open}
    onOpenChangeComplete={listbox.settled}
    onValueChange={(next) => {
      if (next) onChange(next);
    }}
  >
    <Select.Trigger {...triggerAttrs} class={TRIGGER_CLASS}> {@render face()} </Select.Trigger>
    {#if listbox.mounted}
      <Select.Content align="start" class="max-h-72">
        {#each groups as group (group.heading)}
          {#if group.heading}
            <Select.Group>
              <Select.GroupHeading class="px-2 py-1 text-[11px] font-medium text-tone-neutral">
                {group.heading}
              </Select.GroupHeading>
              {#each group.options as option (option.value)}
                {@render item(option)}
              {/each}
            </Select.Group>
          {:else}
            {#each group.options as option (option.value)}
              {@render item(option)}
            {/each}
          {/if}
        {/each}
      </Select.Content>
    {/if}
  </Select.Root>
{:else}
  <button
    {...triggerAttrs}
    type="button"
    class={cn(Select.SELECT_TRIGGER_CLASS, TRIGGER_CLASS)}
    {disabled}
    aria-haspopup="listbox"
    data-placeholder={value === null ? "" : undefined}
    onclick={openWhenLive(live, () => {
      listbox.open = true;
    })}
  >
    {@render face()}
    <ChevronDown class={Select.SELECT_TRIGGER_ICON_CLASS} />
  </button>
{/if}
