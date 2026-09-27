<script lang="ts">
  import type { Snippet } from "svelte";
  import type {
    CodeFileContent,
    CodeFilePreviewBlock,
    FilePreviewFile,
    FilePreviewSource,
  } from "#lib/components/ui/file-preview/types.js";
  import { m } from "@reintersect/copy/messages";
  import { Effect } from "effect";
  import { untrack } from "svelte";
  import { Button } from "#lib/components/ui/button/index.js";
  import { formatFileSize } from "#lib/components/ui/file-preview/formatFileSize.js";
  import { codeLanguageForFile } from "#lib/components/ui/file-preview/language.js";
  import { TEXT_MAX_BYTES } from "#lib/components/ui/file-preview/limits.js";
  import { loadTextFile } from "#lib/components/ui/file-preview/loaders/text.js";
  import { PreviewLoader } from "#lib/components/ui/file-preview/previewLoader.svelte.js";
  import { cn } from "#lib/utils.js";

  interface Props {
    file: FilePreviewFile;
    live: boolean;
    source: FilePreviewSource;
    code: Snippet<[CodeFilePreviewBlock]>;
    actions?: Snippet;
    class?: string;
  }

  const { file, live, source, code, actions, class: className }: Props = $props();

  const COLLAPSED_BYTES = 1536;
  const COLLAPSED_REM = 30;
  const BYTES_PER_LINE = 60;
  const LINE_REM = 1.4;
  const PADDING_REM = 2.125;

  const language = $derived(codeLanguageForFile(file));
  const sizeLabel = $derived(formatFileSize(file.size));
  const textLimit = formatFileSize(TEXT_MAX_BYTES);

  const previewContent = $derived(
    file.textPreview && { language, content: file.textPreview.text, truncated: false },
  );

  const loader = new PreviewLoader<CodeFileContent>({
    key: untrack(() => `text:${file.urls.inline}`),
    kind: "text",
    size: () => file.size,
    maxAutoBytes: TEXT_MAX_BYTES,
    live: () => live,
    source: untrack(() => source),
    peek: () => (file.textPreview?.complete ? previewContent : undefined),
    load: () =>
      loadTextFile(file.urls, file.size).pipe(
        Effect.map(({ text, truncated }) => ({ language, content: text, truncated })),
      ),
    openedOnView: () => file.textPreview !== undefined,
  });

  const block = $derived.by(() => {
    if (loader.state.status === "ready") return loader.state.value;
    if (loader.state.status === "too-large") return;

    return previewContent;
  });

  const reservedHeight = $derived(
    Math.min(Math.ceil(file.size / BYTES_PER_LINE) * LINE_REM + PADDING_REM, COLLAPSED_REM),
  );
</script>

{#snippet fileRow(rowClass: string)}
  <div class={cn("flex min-w-0 items-center gap-2", rowClass)}>
    <span class="flex min-w-0 items-center gap-1 whitespace-nowrap text-xs">
      <span class="truncate font-medium" title={file.fileName}>{file.fileName}</span>
      <span class="text-muted-foreground shrink-0">· {sizeLabel}</span>
    </span>
    {#if actions}
      <span class="flex shrink-0 items-center gap-0.5">{@render actions()}</span>
    {/if}
  </div>
{/snippet}

<div class={cn("flex w-full flex-col gap-1.5", className)} {@attach loader.viewport}>
  {#if block}
    {@render code({ ...block, fileName: file.fileName, sizeLabel, actions })}

    {#if block.truncated}
      <p class="text-muted-foreground px-0.5 text-[11px]">
        {m.ui_file_preview_text_truncated({ limit: textLimit })}
      </p>
    {/if}
  {:else if loader.state.status === "too-large"}
    <div
      class="border-border/70 bg-muted/45 flex flex-col gap-2 rounded-xl border px-3 py-2.5 text-[12px]"
    >
      {@render fileRow("justify-between")}
      <div class="flex items-center gap-3">
        <span class="text-muted-foreground flex-1">
          {m.ui_file_preview_text_too_large({ limit: textLimit })}
        </span>
        <Button size="sm" variant="secondary" onclick={() => loader.request("click")}>
          {m.ui_file_preview_load()}
        </Button>
      </div>
    </div>
  {:else if loader.state.status === "failed"}
    <div
      class="border-border/70 bg-muted/45 flex flex-col gap-1 rounded-xl border px-3 py-2.5 text-[12px]"
    >
      {@render fileRow("justify-between")}
      <span class="text-muted-foreground">{m.ui_file_preview_unavailable()}</span>
    </div>
  {:else}
    <div
      class={cn(
        "border-border/70 bg-muted/45 rounded-xl border px-3 pt-3",
        file.size > COLLAPSED_BYTES && "min-h-[30rem]",
      )}
      style:min-height={file.size > COLLAPSED_BYTES ? undefined : `${reservedHeight}rem`}
      aria-busy={loader.state.status === "loading"}
    >
      {@render fileRow("justify-end")}
    </div>
  {/if}
</div>
