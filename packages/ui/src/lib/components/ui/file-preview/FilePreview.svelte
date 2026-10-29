<script lang="ts">
  import type { Snippet } from "svelte";
  import type {
    CodeFilePreviewBlock,
    FilePreviewFile,
    FilePreviewGallery,
    FilePreviewSource,
    FilePreviewUrls,
    FilePreviewVariant,
    TextPreview,
  } from "./types.ts";
  import { filePreviewKind } from "@reintersect/effect/types/filePreviewKind";
  import { Match } from "effect";
  import { untrack } from "svelte";
  import DocxCard from "#lib/components/ui/file-preview/cards/DocxCard.svelte";
  import GenericFileRow from "#lib/components/ui/file-preview/cards/GenericFileRow.svelte";
  import ImageFileCard from "#lib/components/ui/file-preview/cards/ImageFileCard.svelte";
  import IworkCard from "#lib/components/ui/file-preview/cards/IworkCard.svelte";
  import PdfCard from "#lib/components/ui/file-preview/cards/PdfCard.svelte";
  import PresentationCard from "#lib/components/ui/file-preview/cards/PresentationCard.svelte";
  import SpreadsheetCard from "#lib/components/ui/file-preview/cards/SpreadsheetCard.svelte";
  import AudioPlayer from "#lib/components/ui/file-preview/inline/AudioPlayer.svelte";
  import CodeFilePreview from "#lib/components/ui/file-preview/inline/CodeFilePreview.svelte";
  import FontSpecimen from "#lib/components/ui/file-preview/inline/FontSpecimen.svelte";
  import {
    peekSniffedText,
    shouldSniff,
    sniffFileIsText,
  } from "#lib/components/ui/file-preview/loaders/sniff.js";
  import { documentFormat, presentationFormat } from "./documentFormat.ts";
  import { TEXT_MAX_BYTES } from "./limits.ts";
  import { PreviewLoader } from "./previewLoader.svelte.ts";

  interface Props {
    id: string;
    fileName: string;
    mimeType: string;
    size: number;
    pageCount?: number | null;
    renderedPageCount?: number | null;
    width?: number | null;
    height?: number | null;
    blurhash?: string | null;
    urls: FilePreviewUrls;
    textPreview?: TextPreview;
    source: FilePreviewSource;
    live?: boolean;
    available?: boolean;
    gallery?: FilePreviewGallery;
    actions?: Snippet;
    code?: Snippet<[CodeFilePreviewBlock]>;
    variant?: FilePreviewVariant;
    class?: string;
  }

  const {
    id,
    fileName,
    mimeType,
    size,
    pageCount,
    renderedPageCount,
    width,
    height,
    blurhash,
    urls,
    textPreview,
    source,
    live = true,
    available = true,
    gallery,
    actions,
    code,
    variant = "card",
    class: className,
  }: Props = $props();

  const file: FilePreviewFile = $derived({
    id,
    fileName,
    mimeType,
    size,
    pageCount: pageCount ?? undefined,
    renderedPageCount: renderedPageCount ?? undefined,
    width: width ?? undefined,
    height: height ?? undefined,
    blurhash: blurhash ?? undefined,
    urls,
    textPreview,
  });

  const branch = $derived.by(() => {
    if (!available) return "generic";

    return Match.value(filePreviewKind({ fileName, mimeType })).pipe(
      Match.when("image", () => "image" as const),
      Match.when("pdf", () => "pdf" as const),
      Match.when("iwork", () => "iwork" as const),
      Match.when("presentation", () =>
        presentationFormat(file) === "pptx" ? ("presentation" as const) : ("generic" as const),
      ),
      Match.when("spreadsheet", () => "spreadsheet" as const),
      Match.when("document", () =>
        documentFormat(file) === "unsupported" ? ("generic" as const) : ("document" as const),
      ),
      Match.when("audio", () => "audio" as const),
      Match.when("font", () => "font" as const),
      Match.when("text", () => (code ? ("code" as const) : ("generic" as const))),
      Match.when("other", () => {
        if (!shouldSniff(file)) return "generic" as const;
        if (textPreview && code) return "code" as const;
        if (live) return "sniff" as const;

        return peekSniffedText(urls) && code ? ("code" as const) : ("generic" as const);
      }),
      Match.exhaustive,
    );
  });

  const sniff = new PreviewLoader<boolean>({
    key: untrack(() => `sniff:${urls.inline}`),
    kind: "other",
    size: () => size,
    maxAutoBytes: TEXT_MAX_BYTES,
    live: () => live && branch === "sniff",
    source: untrack(() => source),
    peek: () => peekSniffedText(urls),
    load: () => sniffFileIsText(urls),
    silent: true,
  });

  const sniffedText = $derived(sniff.state.status === "ready" && sniff.state.value);
</script>

{#snippet genericRow()}
  <GenericFileRow {fileName} {mimeType} {size} {actions} class={className} />
{/snippet}

{#if branch === "image"}
  <ImageFileCard {file} {gallery} {live} {actions} class={className} />
{:else if branch === "pdf"}
  <PdfCard {file} {source} {live} {gallery} {actions} {variant} class={className} />
{:else if branch === "iwork"}
  <IworkCard {file} {source} {live} {gallery} {actions} {variant} class={className} />
{:else if branch === "presentation"}
  <PresentationCard {file} {source} {live} {gallery} {actions} {variant} class={className} />
{:else if branch === "spreadsheet"}
  <SpreadsheetCard {file} {source} {live} {actions} {variant} class={className} />
{:else if branch === "document"}
  <DocxCard {file} {source} {live} {actions} {variant} class={className} />
{:else if branch === "audio"}
  <AudioPlayer {file} {source} {live} {actions} class={className} />
{:else if branch === "font"}
  <FontSpecimen {file} {source} {live} {actions} class={className} />
{:else if branch === "code" && code}
  <CodeFilePreview {file} {source} {live} {code} {actions} class={className} />
{:else if branch === "sniff"}
  <div class="w-full" {@attach sniff.viewport}>
    {#if sniffedText && code}
      <CodeFilePreview {file} {source} {live} {code} {actions} class={className} />
    {:else}
      {@render genericRow()}
    {/if}
  </div>
{:else}
  {@render genericRow()}
{/if}
