<script lang="ts">
  import type { ChoiceOptionView } from "@reintersect/tiptap/isomorphic/blockUiView";
  import type { ChoiceInputs } from "./types";
  import { cn } from "@reintersect/ui/utils";
  import BlockUiLabel from "#svelte/nodes/blockUi/primitives/BlockUiLabel.svelte";
  import ChoiceCount from "./ChoiceCount.svelte";

  interface Props {
    options: ReadonlyArray<ChoiceOptionView>;
    selected: ReadonlyArray<string>;
    inputs: ChoiceInputs | undefined;
    resultsPending?: boolean;
  }

  const { options, selected, inputs, resultsPending = false }: Props = $props();

  const id = $props.id();
</script>

<div
  class="flex w-full min-w-0 gap-0.5 rounded-lg bg-foreground/[0.06] p-0.5"
  role={inputs ? undefined : "list"}
>
  {#each options as option, index (option.value)}
    {@const checked = selected.includes(option.value)}
    {@const descriptionId = option.description ? `${id}-${index}-description` : undefined}
    <svelte:element
      this={inputs ? "label" : "div"}
      role={inputs ? undefined : "listitem"}
      class={cn(
        "relative flex min-h-7 min-w-0 flex-1 basis-0 items-center justify-center gap-1.5 rounded-md px-2 py-1 text-center text-[13px] leading-[1.3] text-tone-neutral transition-[color,background-color,box-shadow] duration-150 [@media(pointer:coarse)]:min-h-10",
        "has-[input:enabled]:cursor-pointer has-[input:enabled]:hover:text-foreground",
        "has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-inset has-[:focus-visible]:ring-ring/60",
        checked &&
          "bg-[var(--thread-surface,hsl(var(--background)))] text-foreground shadow-sm ring-1 ring-foreground/10",
        option.result?.leading && "font-medium text-foreground",
      )}
    >
      {#if inputs}
        <input
          type={inputs.multiple ? "checkbox" : "radio"}
          name={inputs.name}
          value={option.value}
          {checked}
          aria-invalid={inputs.invalid ? "true" : undefined}
          aria-describedby={descriptionId}
          class="sr-only"
          onchange={(event) => inputs.onToggle(option.value, event.currentTarget.checked)}
        >
      {/if}
      <BlockUiLabel labelRole="option" text={option.label} class="min-w-0" />
      {#if option.description && !inputs}
        <span class="sr-only">{option.description}</span>
      {/if}
      {#if option.result}
        <span
          class={cn("shrink-0 text-xs text-tone-neutral", resultsPending && "invisible")}
          aria-hidden={resultsPending ? "true" : undefined}
          ><ChoiceCount result={option.result} /></span
        >
      {/if}
    </svelte:element>
    {#if option.description && inputs}
      <span id={descriptionId} class="sr-only">{option.description}</span>
    {/if}
  {/each}
</div>
