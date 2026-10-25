<script lang="ts">
  import PencilLineIcon from "@lucide/svelte/icons/pencil-line";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn } from "@reintersect/ui";
  import { EASE } from "./lib";

  interface Props {
    questionIndex: number;
    draft: string;
    pillLabel: string;
    isHighlighted: boolean;
    disabled: boolean;
    onFocus: () => void;
    onDraftChange: (value: string) => void;
    onCommit: () => void;
  }

  const {
    questionIndex,
    draft,
    pillLabel,
    isHighlighted,
    disabled,
    onFocus,
    onDraftChange,
    onCommit,
  }: Props = $props();

  let inputElement = $state<HTMLInputElement>();

  const isRowChrome = (target: EventTarget | null) =>
    target instanceof Element && !target.closest("button, input");

  const keepFocusOnRowChrome = (event: MouseEvent) => {
    if (isRowChrome(event.target)) event.preventDefault();
  };

  const focusInputFromRowChrome = (event: MouseEvent) => {
    if (isRowChrome(event.target)) inputElement?.focus();
  };

  const blurWhenQuestionChanges = (element: HTMLInputElement) => {
    void questionIndex;

    if (document.activeElement === element) element.blur();
  };
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<!-- biome-ignore lint/a11y/useKeyWithClickEvents: the input inside is the keyboard path; the row only forwards pointer clicks to it -->
<form
  class={cn(
    "flex w-full cursor-text items-center gap-3 rounded-2xl px-2 py-1.5",
    EASE,
    isHighlighted
      ? "bg-muted/70 dark:bg-muted/50"
      : "focus-within:bg-muted/70 dark:focus-within:bg-muted/50 hover:bg-muted/70 dark:hover:bg-muted/50",
  )}
  onmousedown={keepFocusOnRowChrome}
  onclick={focusInputFromRowChrome}
  onsubmit={(event) => {
    event.preventDefault();

    if (draft.trim()) onCommit();
  }}
>
  <span
    class="bg-muted border border-muted-foreground/20 text-muted-foreground flex size-8 shrink-0 items-center justify-center rounded-full"
  >
    <PencilLineIcon class="size-4" />
  </span>
  <input
    bind:this={inputElement}
    {@attach blurWhenQuestionChanges}
    placeholder={m.agents_multi_choice_free_text_placeholder()}
    {disabled}
    class="placeholder:text-muted-foreground min-w-0 flex-1 bg-transparent text-sm leading-6 outline-none"
    value={draft}
    onfocus={onFocus}
    oninput={(event) => onDraftChange(event.currentTarget.value)}
  >
  <Button
    type="button"
    size="sm"
    variant={pillLabel === m.agents_multi_choice_skip() ? "outline" : "default"}
    class={cn(
      "h-8 shrink-0 cursor-default rounded-full px-3.5 text-sm",
      pillLabel === m.agents_multi_choice_skip() && "border-card-foreground/15 bg-muted/70 hover:bg-muted",
    )}
    {disabled}
    onclick={onCommit}
  >
    {pillLabel}
  </Button>
</form>
