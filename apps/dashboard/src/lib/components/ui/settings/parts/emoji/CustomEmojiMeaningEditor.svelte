<script lang="ts">
  import { CUSTOM_EMOJI_MEANING_MAX_LENGTH } from "@reintersect/effect/schema";
  import { untrack } from "svelte";

  interface Props {
    initialMeaning: string | null;
    caption: string | null;
    shortcode: string;
    onSave: (meaning: string | null) => void;
    onCancel: () => void;
  }

  const { initialMeaning, caption, shortcode, onSave, onCancel }: Props = $props();

  let draft = $state("");

  const placeholder = $derived(
    caption !== null && initialMeaning === null
      ? `Reads as: ${caption}`
      : "e.g. Shipped and celebrating",
  );

  const save = () => {
    const next = draft.trim();

    if (next === (initialMeaning ?? "")) {
      onCancel();
      return;
    }

    onSave(next.length > 0 ? next : null);
  };

  const handleKeydown = (event: KeyboardEvent) => {
    if (event.key === "Enter") {
      event.preventDefault();
      save();
    }
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      onCancel();
    }
  };

  const prefillAndFocus = (node: HTMLElement) => {
    draft = untrack(() => initialMeaning) ?? "";
    node.focus();
  };
</script>

<input
  bind:value={draft}
  aria-label={`What ${shortcode} means`}
  {placeholder}
  class="min-w-[4ch] max-w-full border-0 bg-transparent p-0 text-[13px] leading-[inherit] text-muted-foreground caret-foreground shadow-none outline-none ring-0 [field-sizing:content] placeholder:text-muted-foreground/60 focus:outline-none focus-visible:ring-0"
  autocomplete="off"
  maxlength={CUSTOM_EMOJI_MEANING_MAX_LENGTH}
  size={Math.max((draft || placeholder).length, 4)}
  onkeydown={handleKeydown}
  onblur={onCancel}
  {@attach prefillAndFocus}
>
