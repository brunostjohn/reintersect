<script lang="ts">
  import type { Snippet } from "svelte";
  import X from "@lucide/svelte/icons/x";
  import { m } from "@reintersect/copy/messages";
  import { buttonVariants } from "#lib/components/ui/button/index.js";
  import * as Dialog from "#lib/components/ui/dialog/index.js";
  import { GalleryOpenOriginal } from "#lib/components/ui/image-gallery/index.js";
  import { cn } from "#lib/utils.js";

  interface Props {
    open: boolean;
    fileName: string;
    openUrl?: string;
    actions?: Snippet;
    onclose: () => void;
    children: Snippet;
  }

  const { open, fileName, openUrl, actions, onclose, children }: Props = $props();
</script>

<Dialog.Root {open} onOpenChange={(next) => { if (!next) onclose(); }}>
  <Dialog.Content
    hideClose
    class="document-dialog h-dvh max-w-none grid-rows-[auto_1fr] gap-0 overflow-hidden rounded-none p-0 sm:h-[90dvh] sm:max-w-5xl sm:rounded-lg"
  >
    <header class="flex min-w-0 items-center gap-1 border-b py-1 pl-4 pr-1">
      <Dialog.Title class="min-w-0 flex-1 truncate text-sm font-medium" title={fileName}
        >{fileName}</Dialog.Title
      >
      {#if openUrl}
        <GalleryOpenOriginal href={openUrl} />
      {/if}
      {@render actions?.()}
      <Dialog.Close
        class={cn(
          buttonVariants({ variant: "ghost", size: "icon" }),
          "size-11 text-muted-foreground hover:text-foreground [&_svg]:size-5",
        )}
        aria-label={m.common_actions_close()}
        title={m.common_actions_close()}
      >
        <X aria-hidden="true" />
      </Dialog.Close>
    </header>
    <div class="min-h-0 overflow-auto">{@render children()}</div>
  </Dialog.Content>
</Dialog.Root>

<style>
  :global(.document-dialog[role="dialog"][data-state="open"]) {
    animation: document-dialog-in 200ms cubic-bezier(0.23, 1, 0.32, 1) both;
  }

  :global(.document-dialog[role="dialog"][data-state="closed"]) {
    animation: document-dialog-out 150ms cubic-bezier(0.23, 1, 0.32, 1) both;
  }

  @media (prefers-reduced-motion: reduce) {
    :global(.document-dialog[role="dialog"][data-state="open"]) {
      animation-name: document-dialog-fade-in;
    }

    :global(.document-dialog[role="dialog"][data-state="closed"]) {
      animation-name: document-dialog-fade-out;
    }
  }

  @keyframes -global-document-dialog-in {
    from {
      opacity: 0;
      transform: translate(-50%, -50%) scale(0.98);
    }
  }

  @keyframes -global-document-dialog-out {
    to {
      opacity: 0;
      transform: translate(-50%, -50%) scale(0.98);
    }
  }

  @keyframes -global-document-dialog-fade-in {
    from {
      opacity: 0;
    }
  }

  @keyframes -global-document-dialog-fade-out {
    to {
      opacity: 0;
    }
  }
</style>
