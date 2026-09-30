<script lang="ts">
  import type { Editor } from "@tiptap/core";
  import ExternalLink from "@lucide/svelte/icons/external-link";
  import LayoutPanelTop from "@lucide/svelte/icons/layout-panel-top";
  import Tag from "@lucide/svelte/icons/tag";
  import Unlink from "@lucide/svelte/icons/unlink";
  import { m } from "@reintersect/copy/messages";
  import { parseReferenceUrl } from "@reintersect/tiptap/isomorphic";
  import { Separator } from "@reintersect/ui";
  import { createHotkeysAttachment } from "@tanstack/svelte-hotkeys";
  import { Debounced } from "runed";
  import ToolbarButton from "#svelte/editor/ui/toolbar/ToolbarButton.svelte";
  import { useExternalReferenceAdapter } from "#svelte/nodes/externalReference/adapter.ts";

  interface LinkPopoverBlockProps {
    url: string;
    editor?: Editor;
    range?: { from: number; to: number } | null;
    onClear: () => void;
    onClose: () => void;
    onSave: (url: string, options?: { close?: boolean }) => void;
  }

  const { url, editor, range, onClear, onClose, onSave }: LinkPopoverBlockProps = $props();

  const adapter = useExternalReferenceAdapter();

  const canSwitch = $derived(Boolean(editor?.schema.nodes.referenceBlock && range));
  const referenceAttrs = $derived(
    canSwitch
      ? parseReferenceUrl(url, {
          appOrigins: adapter?.appOrigins ?? [],
          shareOrigins: adapter?.shareOrigins,
        })
      : undefined,
  );

  const showAs = (display: "chip" | "block") => {
    if (!(editor && range && referenceAttrs)) return;

    const { from, to } = range;
    const switched = editor.commands.linkToReference({ from, to, display, attrs: referenceAttrs });
    if (!switched) return;

    adapter?.onReferenceDisplayChanged?.({
      provider: referenceAttrs.provider,
      from: "link",
      to: display,
      url: referenceAttrs.url,
    });
  };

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
    {#if referenceAttrs}
      <ToolbarButton
        tooltip={m.editor_references_show_as_chip()}
        aria-label={m.editor_references_show_as_chip()}
        onclick={() => showAs("chip")}
        class="h-7 w-7 min-w-6 hover:bg-muted/50 hover:text-primary"
      >
        <Tag class="size-4" />
      </ToolbarButton>
      <ToolbarButton
        tooltip={m.editor_references_show_as_block()}
        aria-label={m.editor_references_show_as_block()}
        onclick={() => showAs("block")}
        class="h-7 w-7 min-w-6 hover:bg-muted/50 hover:text-primary"
      >
        <LayoutPanelTop class="size-4" />
      </ToolbarButton>
      <Separator orientation="vertical" />
    {/if}
    <ToolbarButton
      tooltip={m.editor_link_popover_clear()}
      onclick={onClear}
      class="h-7 w-7 min-w-6 hover:bg-muted/50 hover:text-primary"
    >
      <Unlink class="size-4" />
    </ToolbarButton>
  </div>
</form>
