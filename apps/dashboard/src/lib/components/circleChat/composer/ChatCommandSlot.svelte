<script module lang="ts">
  const INPUT_MODES: Readonly<Record<string, "numeric" | "decimal">> = {
    integer: "numeric",
    number: "decimal",
  };
</script>

<script lang="ts">
  import type { IntegrationCommandOption } from "@reintersect/tiptap-svelte";
  import type { HTMLInputAttributes } from "svelte/elements";
  import type { AppCommandForm } from "./appCommandForm.svelte";
  import type { CommandCaret } from "./types";
  import { cn } from "@reintersect/ui";

  interface Props {
    form: AppCommandForm;
    option: IntegrationCommandOption;
    index: number;
    flagged: boolean;
    aria: HTMLInputAttributes;
  }

  const { form, option, index, flagged, aria }: Props = $props();

  const inputId = $props.id();

  let input = $state<HTMLInputElement>();

  const text = $derived(form.textOf(option.name));

  export const focus = (caret: CommandCaret) => {
    if (input === undefined) return;

    const at = caret === "end" ? input.value.length : 0;

    input.focus();
    input.setSelectionRange(at, at);
  };
</script>

<span
  class={cn("group/pill inline-flex h-7 min-w-0 max-w-full items-stretch overflow-hidden rounded-md bg-muted-foreground/[0.07] ring-1 ring-inset ring-transparent transition-[background-color,box-shadow] focus-within:bg-muted-foreground/[0.11] focus-within:ring-muted-foreground/35 max-md:h-8", flagged && "ring-destructive/50 focus-within:ring-destructive/70")}
  data-command-option={option.name}
>
  <label
    for={inputId}
    class={cn("flex shrink-0 cursor-text items-center bg-muted-foreground/[0.09] px-2 text-xs font-medium text-muted-foreground transition-colors group-focus-within/pill:bg-muted-foreground/15 group-focus-within/pill:text-foreground", flagged && "text-destructive group-focus-within/pill:text-destructive")}
    >{option.name}</label
  >
  <input
    bind:this={input}
    id={inputId}
    data-command-slot={index}
    value={text}
    size={Math.max(text.length, 1)}
    autocomplete="off"
    spellcheck="false"
    inputmode={INPUT_MODES[option.type]}
    {...aria}
    aria-invalid={flagged || undefined}
    class="min-w-[1ch] max-w-full bg-transparent px-2 text-[13px] text-foreground outline-none [field-sizing:content] max-md:text-base"
    oninput={(event) => form.setText(option.name, event.currentTarget.value)}
  >
</span>
