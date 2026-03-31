<script lang="ts">
  import Copy from "@lucide/svelte/icons/copy";
  import ExternalLink from "@lucide/svelte/icons/external-link";
  import Unlink from "@lucide/svelte/icons/unlink";
  import { tick } from "svelte";
  import ToolbarButton from "$lib/components/tiptap/ToolbarButton.svelte";
  import { Separator } from "$lib/components/ui";

  interface LinkPopoverBlockProps {
    url: string;
    onClear: () => void;
    onEdit: () => void;
  }

  const { url, onClear, onEdit }: LinkPopoverBlockProps = $props();

  let copyTitle = $state("Copy");

  const handleOpenLink = () => window.open(url, "_blank", "noopener,noreferrer");
  let keepItOpen = $state(false);
  const handleCopy = () => {
    navigator.clipboard
      .writeText(url)
      .then(() => {
        copyTitle = "Copied!";
        keepItOpen = true;
        setTimeout(() => {
          keepItOpen = false;
          tick().then(() => {
            copyTitle = "Copy";
          });
        }, 1000);
      })
      .catch(console.error);
  };
</script>

<div class="flex h-10 overflow-hidden rounded bg-background p-2 shadow-lg">
  <div class="inline-flex items-center gap-1">
    <ToolbarButton
      tooltip="Edit link"
      onclick={onEdit}
      class="w-fit text-nowrap px-2"
      disableTooltip
      >Edit link</ToolbarButton
    >
    <Separator orientation="vertical" />
    <ToolbarButton tooltip="Open link in a new tab" onclick={handleOpenLink}>
      <ExternalLink class="size-4" />
    </ToolbarButton>
    <Separator orientation="vertical" />
    <ToolbarButton tooltip="Clear link" onclick={onClear}>
      <Unlink class="size-4" />
    </ToolbarButton>
    <Separator orientation="vertical" />
    <ToolbarButton
      tooltip={copyTitle}
      onclick={handleCopy}
      keepTooltipOpen={keepItOpen}
      tooltipOptions={{
        onpointerdown: (e) => {
          if (e.target === e.currentTarget) e.preventDefault();
        },
      }}
    >
      <Copy class="size-4" />
    </ToolbarButton>
  </div>
</div>
