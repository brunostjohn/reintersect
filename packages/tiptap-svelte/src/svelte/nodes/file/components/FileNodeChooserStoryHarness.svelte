<script module lang="ts">
  import { textPreviewPrefix } from "@reintersect/ui/file-preview";
  import { FILE_PREVIEW_FIXTURES } from "@reintersect/ui/file-preview/fixtures";
  import { Option } from "effect";

  export type FileNodeStoryMode = "static" | "interactive" | "editable";

  export type FileNodeStoryFixture = "pdf" | "ts" | "bin";

  const readDataUrl = (blob: Blob) =>
    new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });

  const fixtureFile = async (fixture: FileNodeStoryFixture) => {
    const response = await fetch(FILE_PREVIEW_FIXTURES[fixture].url);
    const blob = await response.blob();
    const preview = textPreviewPrefix(new Uint8Array(await blob.arrayBuffer()));

    return {
      dataUrl: await readDataUrl(blob),
      preview: Option.getOrNull(Option.map(preview, ({ text }) => text)),
    };
  };
</script>

<script lang="ts">
  import type { MediaAdapter } from "#svelte/nodes/image/mediaAdapter.ts";
  import { setFilePreviewAnalytics } from "@reintersect/ui/file-preview";
  import { QueryClient, setQueryClientContext } from "@tanstack/svelte-query";
  import { onDestroy, untrack } from "svelte";
  import { provideImageGallery } from "#svelte/nodes/image/gallery/context.svelte.ts";
  import GalleryHost from "#svelte/nodes/image/gallery/GalleryHost.svelte";
  import { setMediaAdapter } from "#svelte/nodes/image/mediaAdapter.ts";
  import { setRichContentInteractive } from "#svelte/richContentInteractive.ts";
  import FileNodeChooser from "./FileNodeChooser.svelte";

  interface Props {
    mode: FileNodeStoryMode;
    fixture: FileNodeStoryFixture;
    withPreview?: boolean;
    uploaded?: boolean;
    downloads?: boolean;
  }

  const {
    mode,
    fixture,
    withPreview = false,
    uploaded = false,
    downloads = true,
  }: Props = $props();

  const UPLOAD_ID = "storyupload";

  const metadata = $derived(FILE_PREVIEW_FIXTURES[fixture]);
  const file = $derived(fixtureFile(fixture));

  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  setQueryClientContext(queryClient);
  queryClient.mount();

  const media: MediaAdapter = {
    variantUrl: () => FILE_PREVIEW_FIXTURES[untrack(() => fixture)].url,
    imageUrl: () => undefined,
    fileUrl: () => FILE_PREVIEW_FIXTURES[untrack(() => fixture)].url,
    fileContent: "direct",
    downloads: untrack(() => downloads)
      ? {
          file: {
            mutationFn: async () => ({
              url: FILE_PREVIEW_FIXTURES.pdf.url,
              fileName: FILE_PREVIEW_FIXTURES.pdf.fileName,
              mimeType: FILE_PREVIEW_FIXTURES.pdf.mimeType,
            }),
          },
          image: {
            mutationFn: async () => ({
              url: FILE_PREVIEW_FIXTURES.pdf.url,
              fileName: "page.jpg",
              mimeType: "image/jpeg",
            }),
          },
          copyLink: {
            mutationFn: async () => ({
              shareUrl: "https://example.com/files/story",
              fileName: FILE_PREVIEW_FIXTURES.pdf.fileName,
              mimeType: FILE_PREVIEW_FIXTURES.pdf.mimeType,
            }),
          },
        }
      : undefined,
  };

  setMediaAdapter(media);
  setRichContentInteractive(() => mode !== "static");
  setFilePreviewAnalytics(() => undefined);

  const gallery = provideImageGallery();

  onDestroy(() => queryClient.unmount());
</script>

<div class="tiptapEditor w-full max-w-2xl rounded-xl bg-background p-4">
  {#if uploaded}
    <FileNodeChooser
      id={UPLOAD_ID}
      title={metadata.fileName}
      type={metadata.mimeType}
      size={metadata.size}
      pages={fixture === "pdf" ? 2 : null}
      editable={mode === "editable"}
    />
  {:else}
    {#await file then { dataUrl, preview }}
      <FileNodeChooser
        title={metadata.fileName}
        type={metadata.mimeType}
        size={metadata.size}
        file={dataUrl}
        pages={fixture === "pdf" ? 2 : null}
        preview={withPreview ? preview : null}
        editable={mode === "editable"}
      />
    {/await}
  {/if}
</div>

<GalleryHost {gallery} />
