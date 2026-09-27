<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import type { FilePreviewFailureReason } from "#lib/components/ui/file-preview/types.js";
  import { Effect } from "effect";
  import { clearDocxContainers, renderDocx } from "#lib/components/ui/file-preview/loaders/docx.js";
  import { cn } from "#lib/utils.js";

  interface Props {
    bytes: Uint8Array;
    onfailure: (reason: FilePreviewFailureReason) => void;
    variant?: "reader" | "page";
  }

  const { bytes, onfailure, variant = "reader" }: Props = $props();

  let styleContainer = $state<HTMLDivElement>();
  let readerWidth = $state(0);
  let pageSize = $state.raw({ width: 0, height: 0 });
  const scale = $derived(pageSize.width > 0 ? Math.min(1, readerWidth / pageSize.width) : 0);

  const render: Attachment<HTMLDivElement> = (body) => {
    const style = styleContainer;
    if (!style) return;

    const containers = { body, style };

    return Effect.runCallback(
      renderDocx({ bytes, ...containers }).pipe(
        Effect.uninterruptible,
        Effect.andThen(Effect.never),
        Effect.ensuring(Effect.sync(() => clearDocxContainers(containers))),
        Effect.catchTags({
          FilePreviewLibraryLoadError: () => Effect.sync(() => onfailure("library_load")),
          FilePreviewRenderError: () => Effect.sync(() => onfailure("render")),
        }),
      ),
    );
  };

  const observeSize =
    (onsize: (size: DOMRectReadOnly) => void): Attachment<HTMLElement> =>
    (element) => {
      const observer = new ResizeObserver(([entry]) => {
        if (entry) onsize(entry.contentRect);
      });
      observer.observe(element);
      return () => observer.disconnect();
    };

  const measureReader = observeSize(({ width }) => {
    readerWidth = width;
  });

  const measurePage = observeSize(({ width, height }) => {
    pageSize = { width, height };
  });
</script>

{#snippet document()}
  <div bind:this={styleContainer} hidden></div>
  <div class="file-preview-docx-body file-preview-docx-page" {@attach render}></div>
{/snippet}

{#if variant === "page"}
  <div class="file-preview-docx w-max">{@render document()}</div>
{:else}
  <div class="file-preview-docx file-preview-docx-reader bg-muted/30 p-4" {@attach measureReader}>
    <div
      class="mx-auto overflow-hidden"
      style:width={scale > 0 ? `${pageSize.width * scale}px` : undefined}
      style:height={scale > 0 ? `${pageSize.height * scale}px` : undefined}
    >
      <div
        class={cn("w-max origin-top-left", scale === 0 && "invisible")}
        style:transform={`scale(${scale})`}
        {@attach measurePage}
      >
        {@render document()}
      </div>
    </div>
  </div>
{/if}

<style>
  .file-preview-docx-body :global {
    > div {
      background: transparent;
      padding: 0;
    }

    > div > section {
      background: white;
      box-shadow:
        0 1px 2px rgb(0 0 0 / 0.08),
        0 4px 16px rgb(0 0 0 / 0.1);
      margin: 0 auto 1rem;
    }

    > div > section:last-child {
      margin-bottom: 0;
    }
  }

  .file-preview-docx-page :global {
    > div > section {
      width: 794px;
      min-height: 1123px;
      padding: 1in;
      box-shadow: none;
      margin: 0;
    }
  }

  .file-preview-docx-reader :global(.file-preview-docx-body > div) {
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }
</style>
