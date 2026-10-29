<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { STORY_INSTRUCTION_MAX_LENGTH } from "#svelte/nodes/story/limits.ts";
  import {
    STORY_BUBBLE_SURFACE_CLASS,
    STORY_STEER_SUBMIT_CLASS,
  } from "#svelte/nodes/story/visual.ts";

  interface Props {
    agent: string;
    defaultInstruction?: string;
    onSubmit: (instruction: string) => void;
    onCancel: () => void;
  }

  const { agent, defaultInstruction = "", onSubmit, onCancel }: Props = $props();

  // svelte-ignore state_referenced_locally
  let instruction = $state(defaultInstruction);

  const trimmed = $derived(instruction.trim());

  const focusInput: Attachment<HTMLInputElement> = (input) => {
    input.focus();
  };

  const submit = (event: SubmitEvent) => {
    event.preventDefault();

    if (trimmed !== "") onSubmit(trimmed);
  };

  const cancelOnEscape = (event: KeyboardEvent) => {
    if (event.key !== "Escape") return;

    event.preventDefault();
    event.stopPropagation();
    onCancel();
  };
</script>

<form
  class={cn(STORY_BUBBLE_SURFACE_CLASS, "items-center gap-1.5 py-1.5 pe-1.5 ps-2")}
  onsubmit={submit}
  data-story-steer-input=""
>
  <input
    bind:value={instruction}
    type="text"
    autocomplete="off"
    maxlength={STORY_INSTRUCTION_MAX_LENGTH}
    aria-label={m.editor_stories_steer_label({ agent })}
    placeholder={m.editor_stories_steer_placeholder({ agent })}
    class="h-7 w-72 min-w-0 bg-transparent px-1 text-sm outline-none placeholder:text-muted-foreground"
    onkeydown={cancelOnEscape}
    {@attach focusInput}
  >
  <button type="submit" class={STORY_STEER_SUBMIT_CLASS} aria-disabled={trimmed === ""}>
    {m.editor_stories_steer_rewrite()}
  </button>
</form>
