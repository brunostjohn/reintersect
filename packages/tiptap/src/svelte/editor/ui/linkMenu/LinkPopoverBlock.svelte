<script lang="ts">
  import Copy from "@lucide/svelte/icons/copy";
  import ExternalLink from "@lucide/svelte/icons/external-link";
  import Unlink from "@lucide/svelte/icons/unlink";
  import { Separator } from "@reintersect/ui";
  import { tick } from "svelte";
  import ToolbarButton from "@/svelte/editor/ui/toolbar/ToolbarButton.svelte";

  const COPY_FEEDBACK_MS = 1000;

  interface LinkPopoverBlockProps {
    url: string;
    onClear: () => void;
    onEdit: () => void;
  }

  const { url, onClear, onEdit }: LinkPopoverBlockProps = $props();

  let copyTitle = $state("Copy");
  let keepItOpen = $state(false);

  const handleOpenLink = () => window.open(url, "_blank", "noopener,noreferrer");

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      copyTitle = "Copied!";
      keepItOpen = true;
      setTimeout(() => {
        keepItOpen = false;
        void tick().then(() => {
          copyTitle = "Copy";
        });
      }, COPY_FEEDBACK_MS);
    } catch {
      copyTitle = "Copy failed";
    }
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
        onpointerdown: (event) => {
          if (event.target === event.currentTarget) event.preventDefault();
        },
      }}
    >
      <Copy class="size-4" />
    </ToolbarButton>
  </div>
</div>
