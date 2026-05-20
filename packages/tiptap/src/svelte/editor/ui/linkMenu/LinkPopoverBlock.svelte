<script lang="ts">
  import ExternalLink from "@lucide/svelte/icons/external-link";
  import Unlink from "@lucide/svelte/icons/unlink";
  import { Separator } from "@reintersect/ui";
  import { Debounced } from "runed";
  import ToolbarButton from "@/svelte/editor/ui/toolbar/ToolbarButton.svelte";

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

  const handleKeydown = (event: KeyboardEvent) => {
    if (event.key === "Enter") {
      event.preventDefault();
      event.stopPropagation();
      saveAndClose();
      return;
    }

    if (event.key !== "Escape") return;

    event.preventDefault();
    event.stopPropagation();
    onClose();
  };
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
      aria-label="Link URL"
      placeholder="Paste link"
      oninput={handleInput}
      onkeydown={handleKeydown}
      class="h-7 w-72 bg-transparent px-2 text-sm outline-none placeholder:text-muted-foreground"
    >
    <Separator orientation="vertical" />
    <ToolbarButton
      tooltip="Open link in a new tab"
      onclick={handleOpenLink}
      disabled={!isValidUrl}
      class="h-7 w-7 min-w-6 hover:bg-muted/50 hover:text-primary"
    >
      <ExternalLink class="size-4" />
    </ToolbarButton>
    <Separator orientation="vertical" />
    <ToolbarButton
      tooltip="Clear link"
      onclick={onClear}
      class="h-7 w-7 min-w-6 hover:bg-muted/50 hover:text-primary"
    >
      <Unlink class="size-4" />
    </ToolbarButton>
  </div>
</form>
