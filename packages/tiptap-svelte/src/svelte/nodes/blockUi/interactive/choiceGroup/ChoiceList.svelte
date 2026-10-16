<script lang="ts">
  import type { ChoiceOptionView } from "@reintersect/tiptap/isomorphic/blockUiView";
  import type { ChoiceInputs } from "./types";
  import Check from "@lucide/svelte/icons/check";
  import { cn } from "@reintersect/ui/utils";
  import BlockUiLabel from "#svelte/nodes/blockUi/primitives/BlockUiLabel.svelte";
  import { POLL_ROW_CLASS } from "#svelte/nodes/poll/visual.ts";
  import ChoiceCount from "./ChoiceCount.svelte";
  import Facepile from "./Facepile.svelte";

  interface Props {
    options: ReadonlyArray<ChoiceOptionView>;
    selected: ReadonlyArray<string>;
    inputs: ChoiceInputs | undefined;
    resultsPending?: boolean;
  }

  const { options, selected, inputs, resultsPending = false }: Props = $props();

  const id = $props.id();
</script>

<div class="flex min-w-0 flex-col gap-1.5" role={inputs ? undefined : "list"}>
  {#each options as option, index (option.value)}
    {@const checked = selected.includes(option.value)}
    {@const emphasised = checked || option.result?.leading === true}
    {@const inputId = `${id}-${index}`}
    {@const descriptionId = option.description ? `${id}-${index}-description` : undefined}
    <div
      role={inputs ? undefined : "listitem"}
      class={cn(
        POLL_ROW_CLASS,
        "isolate overflow-hidden transition-[background-color,box-shadow] duration-150",
        "has-[input:enabled]:cursor-pointer has-[input:enabled]:hover:bg-foreground/[0.07]",
        "has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring",
        checked && "ring-1 ring-inset ring-foreground/20",
      )}
    >
      {#if option.result}
        <span
          class={cn(
            "pointer-events-none absolute inset-0 -z-10 origin-left transition-[transform,background-color] duration-[260ms] ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-[background-color]",
            emphasised ? "bg-foreground/[0.1]" : "bg-foreground/[0.06]",
          )}
          style:transform={`scaleX(${option.result.fill})`}
          aria-hidden="true"
        ></span>
      {/if}
      {#if inputs}
        <span class="relative grid size-4 shrink-0 place-items-center">
          <input
            id={inputId}
            type={inputs.multiple ? "checkbox" : "radio"}
            name={inputs.name}
            value={option.value}
            {checked}
            aria-invalid={inputs.invalid ? "true" : undefined}
            aria-describedby={descriptionId}
            class={cn(
              "peer absolute inset-0 m-0 cursor-[inherit] appearance-none border border-foreground/35 bg-transparent transition-colors focus-visible:outline-none",
              "checked:border-foreground checked:bg-foreground disabled:border-foreground/20 disabled:checked:border-foreground/55 disabled:checked:bg-foreground/55",
              inputs.multiple ? "rounded-[4px]" : "rounded-full",
            )}
            onchange={(event) => inputs.onToggle(option.value, event.currentTarget.checked)}
          >
          {#if inputs.multiple}
            <Check
              class="pointer-events-none relative size-3 scale-50 text-background opacity-0 transition-[opacity,transform] duration-150 ease-out peer-checked:scale-100 peer-checked:opacity-100 motion-reduce:scale-100"
              strokeWidth={3}
              aria-hidden="true"
            />
          {:else}
            <span
              class="pointer-events-none relative size-1.5 scale-50 rounded-full bg-background opacity-0 transition-[opacity,transform] duration-150 ease-out peer-checked:scale-100 peer-checked:opacity-100 motion-reduce:scale-100"
              aria-hidden="true"
            ></span>
          {/if}
        </span>
      {/if}
      <span class="flex min-w-0 flex-1 flex-col gap-0.5">
        <svelte:element
          this={inputs ? "label" : "span"}
          for={inputs ? inputId : undefined}
          class={cn(
            "min-w-0",
            inputs && "after:absolute after:inset-0 after:cursor-[inherit] after:content-['']",
          )}
        >
          <BlockUiLabel
            labelRole="option"
            text={option.label}
            class={cn("relative z-[1] text-foreground", option.result?.leading && "font-medium")}
          />
        </svelte:element>
        {#if option.description}
          <span class="pointer-events-none relative min-w-0 [&_button]:pointer-events-auto">
            <BlockUiLabel
              labelRole="description"
              id={descriptionId}
              text={option.description}
              class="text-xs leading-[1.4] text-tone-neutral"
            />
          </span>
        {/if}
      </span>
      {#if option.result}
        <span
          class={cn(
            "pointer-events-none relative flex shrink-0 items-center text-[13px]",
            emphasised ? "text-foreground/85" : "text-tone-neutral",
            resultsPending && "invisible",
          )}
          aria-hidden={resultsPending ? "true" : undefined}
        >
          <Facepile voters={option.result.voters} />
          <ChoiceCount result={option.result} />
        </span>
      {/if}
    </div>
  {/each}
</div>
