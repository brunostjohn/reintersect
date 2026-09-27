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
  import type { UploadProviderContext } from "#svelte/nodes/file/uploadProviderContext.ts";
  import { setFilePreviewAnalytics } from "@reintersect/ui/file-preview";
  import { QueryClient, setQueryClientContext } from "@tanstack/svelte-query";
  import { onDestroy, setContext } from "svelte";
  import { UPLOAD_PROVIDER_CONTEXT_KEY } from "#svelte/nodes/file/uploadProviderContext.ts";
  import { provideImageGallery } from "#svelte/nodes/image/gallery/context.svelte.ts";
  import GalleryHost from "#svelte/nodes/image/gallery/GalleryHost.svelte";
  import { setRichContentInteractive } from "#svelte/richContentInteractive.ts";
  import FileNodeChooser from "./FileNodeChooser.svelte";

  interface Props {
    mode: FileNodeStoryMode;
    fixture: FileNodeStoryFixture;
    withPreview?: boolean;
  }

  const { mode, fixture, withPreview = false }: Props = $props();

  const metadata = $derived(FILE_PREVIEW_FIXTURES[fixture]);
  const file = $derived(fixtureFile(fixture));

  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  setQueryClientContext(queryClient);
  queryClient.mount();

  const uploadProvider: UploadProviderContext = {
    uploadMutationOptions: { mutationFn: async () => ({ id: "story-upload" }) },
    downloadMutationOptions: {
      mutationFn: async () => ({
        url: FILE_PREVIEW_FIXTURES.pdf.url,
        fileName: FILE_PREVIEW_FIXTURES.pdf.fileName,
        mimeType: FILE_PREVIEW_FIXTURES.pdf.mimeType,
      }),
    },
    downloadImageMutationOptions: {
      mutationFn: async () => ({
        url: FILE_PREVIEW_FIXTURES.pdf.url,
        fileName: "page.jpg",
        mimeType: "image/jpeg",
      }),
    },
    copyLinkMutationOptions: {
      mutationFn: async () => ({
        shareUrl: "https://example.com/files/story",
        fileName: FILE_PREVIEW_FIXTURES.pdf.fileName,
        mimeType: FILE_PREVIEW_FIXTURES.pdf.mimeType,
      }),
    },
    videoUpload: {
      create: () => new Promise(() => undefined),
      complete: () => new Promise(() => undefined),
      onFailed: () => {},
    },
  };

  setContext(UPLOAD_PROVIDER_CONTEXT_KEY, uploadProvider);
  setRichContentInteractive(() => mode !== "static");
  setFilePreviewAnalytics(() => undefined);

  const gallery = provideImageGallery();

  onDestroy(() => queryClient.unmount());
</script>

<div class="tiptapEditor w-full max-w-2xl rounded-xl bg-background p-4">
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
</div>

<GalleryHost {gallery} />
