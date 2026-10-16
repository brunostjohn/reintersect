<script lang="ts">
  import type { ChoiceOptionView } from "@reintersect/tiptap/isomorphic/blockUiView";
  import type { ChoiceInputs } from "./types";
  import Check from "@lucide/svelte/icons/check";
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

<div class="flex min-w-0 flex-wrap gap-1.5" role={inputs ? undefined : "list"}>
  {#each options as option, index (option.value)}
    {@const checked = selected.includes(option.value)}
    {@const descriptionId = option.description ? `${id}-${index}-description` : undefined}
    <svelte:element
      this={inputs ? "label" : "div"}
      role={inputs ? undefined : "listitem"}
      class={cn(
        "relative inline-flex min-h-8 min-w-0 max-w-full items-center gap-1.5 rounded-full border border-[color:var(--thread-edge,hsl(var(--border)))] px-3 py-1 text-[13px] leading-[1.3] text-foreground/85 transition-[color,background-color,border-color] duration-150 [@media(pointer:coarse)]:min-h-10",
        "has-[input:enabled]:cursor-pointer has-[input:enabled]:hover:bg-foreground/[0.05]",
        "has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring/60",
        checked && "border-foreground/40 bg-foreground/[0.08] text-foreground",
        option.result?.leading && "font-medium",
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
      {#if checked}
        <Check class="size-3.5 shrink-0" aria-hidden="true" />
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
