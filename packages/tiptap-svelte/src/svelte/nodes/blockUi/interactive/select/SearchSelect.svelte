<script lang="ts">
  import type { SelectOption } from "@reintersect/tiptap/isomorphic/blockUi";
  import type {
    IntegrationBlockSearchOption,
    SearchOutcome,
  } from "#svelte/nodes/blockUi/context/index.ts";
  import Check from "@lucide/svelte/icons/check";
  import ChevronsUpDown from "@lucide/svelte/icons/chevrons-up-down";
  import { m } from "@reintersect/copy/messages";
  import * as Command from "@reintersect/ui/components/Command";
  import * as Popover from "@reintersect/ui/components/Popover";
  import { COMPACT_MENU_CONTENT_CLASS } from "@reintersect/ui/menuAppearance";
  import { cn } from "@reintersect/ui/utils";
  import { onDestroy } from "svelte";
  import { openWhenLive, useBlockUiLive } from "#svelte/nodes/blockUi/frame/live.svelte.ts";
  import BlockUiSpinner from "#svelte/nodes/blockUi/frame/spinner/BlockUiSpinner.svelte";
  import { BLOCK_UI_CONTROL_CLASS } from "#svelte/nodes/blockUi/interactive/visual.ts";
  import BlockUiLabel from "#svelte/nodes/blockUi/primitives/BlockUiLabel.svelte";
  import { MountWhileOpen } from "#svelte/nodes/blockUi/primitives/mountWhileOpen.svelte.ts";
  import { POLL_FOOTER_BUTTON_CLASS } from "#svelte/nodes/poll/visual.ts";
  import { OptionSearch } from "./optionSearch.svelte";

  interface Props {
    id: string;
    value: string | null;
    valueLabel: string | undefined;
    placeholder: string;
    disabled: boolean;
    describedBy: string | undefined;
    invalid: boolean;
    suggestions: ReadonlyArray<SelectOption>;
    search: (query: string) => Promise<SearchOutcome>;
    onChange: (option: IntegrationBlockSearchOption) => void;
  }

  const {
    id,
    value,
    valueLabel,
    placeholder,
    disabled,
    describedBy,
    invalid,
    suggestions,
    search,
    onChange,
  }: Props = $props();

  const live = useBlockUiLive();

  const optionSearch = new OptionSearch((query) => search(query));
  const picker = new MountWhileOpen(live);

  const triggerAttrs = $derived({
    id,
    disabled,
    "aria-describedby": describedBy,
    "aria-invalid": invalid ? ("true" as const) : undefined,
  });
  const searchState = $derived(optionSearch.state);
  const shown = $derived(searchState.status === "idle" ? suggestions : searchState.options);

  const choose = (option: IntegrationBlockSearchOption) => {
    picker.open = false;
    onChange(option);
  };

  onDestroy(() => optionSearch.dispose());
</script>

{#snippet trigger(props: Record<string, unknown>)}
  <button
    {...props}
    type="button"
    class={cn(BLOCK_UI_CONTROL_CLASS, "flex items-center justify-between gap-2 text-left")}
  >
    <div class={cn("min-w-0 flex-1", !valueLabel && "text-tone-neutral")}>
      <BlockUiLabel labelRole="option" text={valueLabel ?? placeholder} />
    </div>
    <ChevronsUpDown class="size-3.5 shrink-0 text-tone-neutral" aria-hidden="true" />
  </button>
{/snippet}

{#if live.current}
  <Popover.Root
    bind:open={picker.open}
    onOpenChange={(next) => {
      if (!next) optionSearch.update("");
    }}
    onOpenChangeComplete={picker.settled}
  >
    <Popover.Trigger {...triggerAttrs}>
      {#snippet child({ props })}
        {@render trigger(props)}
      {/snippet}
    </Popover.Trigger>
    {#if picker.mounted}
      <Popover.Content
        align="start"
        class={cn(
          COMPACT_MENU_CONTENT_CLASS,
          "w-[var(--bits-popover-anchor-width)] min-w-56 max-w-[min(24rem,calc(100vw-2rem))] p-0",
        )}
      >
        <Command.Root shouldFilter={false} class="bg-transparent text-foreground">
          <Command.Input
            placeholder={m.common_actions_search()}
            class="h-9 text-[13px] md:text-[13px]"
            oninput={(event) => optionSearch.update(event.currentTarget.value)}
          />
          <Command.List class="max-h-64 p-1">
            {#each shown as option (option.value)}
              <Command.Item
                value={option.value}
                class="items-start rounded-lg text-[13px]"
                onSelect={() => choose(option)}
              >
                <span class="flex min-w-0 flex-1 flex-col">
                  <BlockUiLabel labelRole="option" text={option.label} />
                  {#if "description" in option && option.description}
                    <BlockUiLabel
                      labelRole="meta"
                      text={option.description}
                      class="text-xs leading-4"
                    />
                  {/if}
                </span>
                {#if option.value === value}
                  <span class="flex h-[1lh] shrink-0 items-center">
                    <Check class="size-3.5" aria-hidden="true" />
                  </span>
                {/if}
              </Command.Item>
            {/each}
          </Command.List>
          <div class="flex min-w-0 items-center gap-2 px-2">
            <p
              role="status"
              class="m-0 flex min-w-0 flex-1 items-center gap-2 text-xs text-tone-neutral [&:not(:empty)]:py-2"
            >
              {#if searchState.status === "searching"}
                <BlockUiSpinner class="size-3.5" />
                <span>{m.integration_blocks_interactive_select_searching()}</span>
              {:else if searchState.status === "failed"}
                <span class="text-tone-danger"
                  >{m.integration_blocks_interactive_search_failed()}</span
                >
              {:else if searchState.status === "completed" && searchState.options.length === 0}
                <span>{m.common_feedback_no_matches_for({ query: searchState.query })}</span>
              {:else if searchState.status === "idle" && suggestions.length === 0}
                <span>{m.integration_blocks_interactive_select_search_hint()}</span>
              {/if}
            </p>
            {#if searchState.status === "failed"}
              <button
                type="button"
                class={cn(POLL_FOOTER_BUTTON_CLASS, "shrink-0 text-xs text-foreground")}
                onclick={() => optionSearch.retry()}
              >
                {m.common_actions_try_again()}
              </button>
            {/if}
          </div>
        </Command.Root>
      </Popover.Content>
    {/if}
  </Popover.Root>
{:else}
  {@render trigger({
    ...triggerAttrs,
    "aria-haspopup": "dialog",
    onclick: openWhenLive(live, () => {
      picker.open = true;
    }),
  })}
{/if}
