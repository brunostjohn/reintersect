<script module lang="ts">
  const CHARS_LEFT_FROM = 40;
</script>

<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { NOTE_TEXT_MAX_LENGTH } from "@reintersect/effect/schema";
  import { Button } from "@reintersect/ui";
  import { untrack } from "svelte";

  interface Props {
    initialText: string;
    onSave: (text: string) => void;
    onCancel: () => void;
  }

  const { initialText, onSave, onCancel }: Props = $props();

  const id = $props.id();

  let draft = $state(untrack(() => initialText));

  const trimmed = $derived(draft.trim());
  const left = $derived(NOTE_TEXT_MAX_LENGTH - draft.length);
  const canSave = $derived(trimmed.length > 0 && trimmed.length <= NOTE_TEXT_MAX_LENGTH);

  const save = () => {
    if (!canSave) return;
    if (trimmed === initialText.trim()) {
      onCancel();
      return;
    }

    onSave(trimmed);
  };

  const handleKeydown = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      onCancel();
    }
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      save();
    }
  };

  const focusAtEnd = (node: HTMLTextAreaElement) => {
    node.focus();
    node.setSelectionRange(node.value.length, node.value.length);
  };
</script>

<form
  class="flex flex-col gap-2"
  onsubmit={(event) => {
    event.preventDefault();
    save();
  }}
>
  <textarea
    bind:value={draft}
    aria-label={m.circle_agent_notepad_note_text_label()}
    aria-describedby={left <= CHARS_LEFT_FROM ? `${id}-left` : undefined}
    maxlength={NOTE_TEXT_MAX_LENGTH}
    rows={2}
    class="block min-h-16 w-full resize-none rounded-md border border-input bg-background px-2.5 py-2 text-base leading-5 text-foreground caret-foreground [field-sizing:content] placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:text-[13px]"
    onkeydown={handleKeydown}
    {@attach focusAtEnd}
  ></textarea>

  <div class="flex min-h-8 items-center gap-2">
    {#if left <= CHARS_LEFT_FROM}
      <span id="{id}-left" class="text-xs tabular-nums text-muted-foreground" aria-live="polite">
        {m.circle_agent_notepad_note_chars_left({ count: left })}
      </span>
    {/if}
    <Button
      type="button"
      variant="ghost"
      size="sm"
      class="ml-auto h-8 px-3 text-[13px]"
      onclick={onCancel}
    >
      {m.circle_agent_notepad_note_cancel()}
    </Button>
    <Button type="submit" size="sm" class="h-8 px-3 text-[13px]" disabled={!canSave}>
      {m.circle_agent_notepad_note_save()}
    </Button>
  </div>
</form>
