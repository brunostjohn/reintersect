<script lang="ts" module>
  const IWORK_LABELS: Partial<Record<string, string>> = {
    pages: "Pages",
    numbers: "Numbers",
    key: "Keynote",
  };
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import type { Attachment } from "svelte/attachments";
  import type { FilePreviewError } from "#lib/components/ui/file-preview/errors.js";
  import type {
    FilePreviewFile,
    FilePreviewGallery,
    FilePreviewSource,
    FilePreviewVariant,
  } from "#lib/components/ui/file-preview/types.js";
  import { filePreviewExtension } from "@reintersect/effect/types/filePreviewKind";
  import { Effect, Option } from "effect";
  import { untrack } from "svelte";
  import {
    getFilePreviewAnalytics,
    reportFilePreviewOutcome,
  } from "#lib/components/ui/file-preview/analytics.js";
  import {
    AUTO_LOAD_MAX_BYTES,
    CLICK_LOAD_MAX_BYTES,
  } from "#lib/components/ui/file-preview/limits.js";
  import {
    loadBytes,
    peekArtifact,
    retainArtifact,
  } from "#lib/components/ui/file-preview/loaders/byteCache.js";
  import { loadIworkPreview } from "#lib/components/ui/file-preview/loaders/iwork.js";
  import { PreviewLoader } from "#lib/components/ui/file-preview/previewLoader.svelte.js";
  import DocumentCard from "./DocumentCard.svelte";
  import PdfCard from "./PdfCard.svelte";

  interface Props {
    file: FilePreviewFile;
    source: FilePreviewSource;
    live: boolean;
    gallery?: FilePreviewGallery;
    actions?: Snippet;
    class?: string;
    variant?: FilePreviewVariant;
  }

  interface IworkArtifact {
    _tag: "pdf" | "image";
    url: string;
  }

  const { file, source, live, gallery, actions, class: className, variant }: Props = $props();

  const analytics = getFilePreviewAnalytics();

  const artifactKey = untrack(() => `iwork:${file.urls.inline}`);
  const kindLabel = $derived(IWORK_LABELS[filePreviewExtension(file.fileName)] ?? "iWork");

  const retain = (acquire: Effect.Effect<IworkArtifact, FilePreviewError>) =>
    retainArtifact({
      key: artifactKey,
      acquire,
      release: (retained: IworkArtifact) => URL.revokeObjectURL(retained.url),
    });

  const loader = new PreviewLoader({
    key: artifactKey,
    kind: "iwork",
    size: () => file.size,
    maxAutoBytes: AUTO_LOAD_MAX_BYTES,
    live: () => live,
    source: untrack(() => source),
    peek: () =>
      Option.match(peekArtifact<IworkArtifact>(artifactKey), {
        onNone: () => undefined,
        onSome: (cached) => Effect.runSync(retain(Effect.succeed(cached))),
      }),
    load: () =>
      retain(
        loadBytes(file.urls, { maxBytes: CLICK_LOAD_MAX_BYTES }).pipe(
          Effect.flatMap(({ bytes }) => loadIworkPreview(bytes)),
          Effect.map((preview): IworkArtifact => {
            if (preview._tag === "image")
              return { _tag: "image", url: URL.createObjectURL(preview.blob) };

            const blob = new Blob([preview.bytes.slice()], { type: "application/pdf" });
            return { _tag: "pdf", url: URL.createObjectURL(blob) };
          }),
        ),
      ),
  });

  const artifact = $derived(
    loader.state.status === "ready" ? loader.state.value.artifact : undefined,
  );

  const galleryAttachment = $derived(
    gallery && live && artifact?._tag === "image"
      ? gallery.attach(() => ({
          src: artifact.url,
          fileId: file.id,
          alt: file.fileName,
          width: 0,
          height: 0,
        }))
      : undefined,
  );

  const attachment: Attachment<HTMLElement> = (element) => {
    const cleanups = [loader.viewport(element), galleryAttachment?.(element)];

    return () => {
      for (const cleanup of cleanups) cleanup?.();
    };
  };

  const open = () =>
    reportFilePreviewOutcome(analytics, {
      event: "file_preview_opened",
      properties: { kind: "iwork", source, trigger: "click" },
    });

  $effect(() => {
    if (loader.state.status !== "ready") return;

    return loader.state.value.release;
  });
</script>

{#snippet snapshot()}
  {#if artifact?._tag === "image"}
    <img src={artifact.url} alt="" class="size-full object-cover object-top">
  {/if}
{/snippet}

{#if artifact?._tag === "pdf"}
  <PdfCard
    file={{
      ...file,
      urls: { inline: artifact.url, content: "direct" },
    }}
    {source}
    {live}
    {gallery}
    {actions}
    kind="iwork"
    {kindLabel}
    class={className}
    {variant}
  />
{:else}
  <DocumentCard
    fileName={file.fileName}
    mimeType={file.mimeType}
    {kindLabel}
    size={file.size}
    state={loader.state.status}
    interactive={live && gallery !== undefined}
    {snapshot}
    {actions}
    onopen={open}
    onpreview={() => loader.request("click")}
    {attachment}
    blurhash={file.blurhash}
    class={className}
    {variant}
  />
{/if}
