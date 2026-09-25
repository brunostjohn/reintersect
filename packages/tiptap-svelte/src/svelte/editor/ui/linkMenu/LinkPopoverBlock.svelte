<script lang="ts">
  import ExternalLink from "@lucide/svelte/icons/external-link";
  import Unlink from "@lucide/svelte/icons/unlink";
  import { m } from "@reintersect/copy/messages";
  import { Separator } from "@reintersect/ui";
  import { createHotkeysAttachment } from "@tanstack/svelte-hotkeys";
  import { Debounced } from "runed";
  import ToolbarButton from "#svelte/editor/ui/toolbar/ToolbarButton.svelte";

  interface LinkPopoverBlockProps {
    url: string;
    onClear: () => void;
    onClose: () => void;
    onSave: (url: string, options?: { close?: boolean }) => void;
  }

  const { url, onClear, onClose, onSave }: LinkPopoverBlockProps = $props();

  const AUTOSAVE_DELAY_MS = 200;

  let currentUrl = $state("");
  let shouldAutosave = false;
  const debouncedUrl = new Debounced(() => currentUrl, AUTOSAVE_DELAY_MS);
  const isValidUrl = $derived.by(() => {
    try {
      new URL(currentUrl);
      return true;
    } catch {
      return false;
    }
  });

  $effect(() => {
    currentUrl = url ?? "";
    shouldAutosave = false;
  });

  $effect(() => {
    if (!shouldAutosave) return;

    onSave(debouncedUrl.current ?? "");
  });

  const handleOpenLink = () => {
    if (!isValidUrl) return;

    window.open(currentUrl, "_blank", "noopener,noreferrer");
  };

  const saveAndClose = () => {
    const nextUrl = currentUrl ?? "";

    shouldAutosave = false;
    onSave(nextUrl, { close: true });
  };

  const handleSave = (event: Event) => {
    event.preventDefault();
    saveAndClose();
  };

  const handleInput = (event: Event) => {
    const nextUrl =
      event.currentTarget instanceof HTMLInputElement ? event.currentTarget.value : "";

    currentUrl = nextUrl;
    shouldAutosave = true;
  };

  const inputHotkeys = createHotkeysAttachment(
    [
      { hotkey: "Enter", callback: saveAndClose },
      { hotkey: "Escape", callback: () => onClose() },
    ],
    { ignoreInputs: false },
  );
</script>

<form
  tabindex="-1"
  onsubmit={handleSave}
  class="flex rounded-xl border border-card-foreground/15 bg-primary-foreground bg-opacity-100 p-2 text-primary shadow-lg backdrop-blur-lg backdrop-saturate-150 dark:backdrop-brightness-75"
>
  <div class="inline-flex items-center gap-1">
    <input
      value={currentUrl}
      type="url"
      aria-label={m.editor_link_popover_url_label()}
      placeholder={m.editor_link_popover_placeholder()}
      {@attach inputHotkeys}
      oninput={handleInput}
      class="h-7 w-72 bg-transparent px-2 text-sm outline-none placeholder:text-muted-foreground"
    >
    <Separator orientation="vertical" />
    <ToolbarButton
      tooltip={m.editor_link_popover_open()}
      onclick={handleOpenLink}
      disabled={!isValidUrl}
      class="h-7 w-7 min-w-6 hover:bg-muted/50 hover:text-primary"
    >
      <ExternalLink class="size-4" />
    </ToolbarButton>
    <Separator orientation="vertical" />
    <ToolbarButton
      tooltip={m.editor_link_popover_clear()}
      onclick={onClear}
      class="h-7 w-7 min-w-6 hover:bg-muted/50 hover:text-primary"
    >
      <Unlink class="size-4" />
    </ToolbarButton>
  </div>
</form>
