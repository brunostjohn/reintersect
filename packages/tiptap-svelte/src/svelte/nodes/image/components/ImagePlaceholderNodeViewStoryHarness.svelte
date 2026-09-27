<script lang="ts">
  import type { Editor } from "@tiptap/core";
  import type { UploadProviderContext } from "#svelte/nodes/file/uploadProviderContext.ts";
  import { Image as ImageNode } from "@reintersect/tiptap/isomorphic";
  import { QueryClient, setQueryClientContext } from "@tanstack/svelte-query";
  import { Editor as TiptapEditor } from "@tiptap/core";
  import { StarterKit } from "@tiptap/starter-kit";
  import { Either } from "effect";
  import { getAllContexts, onDestroy, untrack } from "svelte";
  import { FileHandler } from "#svelte/nodes/file/fileHandler.ts";
  import { UPLOAD_PROVIDER_CONTEXT_KEY } from "#svelte/nodes/file/uploadProviderContext.ts";
  import { ImagePlaceholder } from "#svelte/nodes/image/imagePlaceholderNode.ts";

  export type ImagePlaceholderStoryMode = "uploading" | "error" | "empty" | "populated";

  interface Props {
    mode: ImagePlaceholderStoryMode;
  }

  const props: Props = $props();

  const mode = $derived(props.mode);
  const placeholderId = $derived(`story-${mode}`);
  const isEditable = $derived(mode === "uploading" || mode === "error");
  const previewUrl = $derived(
    mode === "populated"
      ? "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='960' height='540' viewBox='0 0 960 540'%3E%3Crect width='960' height='540' fill='%23334155'/%3E%3Cpath d='m0 420 200-180 140 120 170-220 450 340H0Z' fill='%2364748b'/%3E%3Ccircle cx='720' cy='150' r='72' fill='%23fbbf24'/%3E%3C/svg%3E"
      : "",
  );
  const storyImage = `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="540" viewBox="0 0 960 540"><rect width="960" height="540" fill="#334155"/><path d="m0 420 200-180 140 120 170-220 450 340H0Z" fill="#64748b"/><circle cx="720" cy="150" r="72" fill="#fbbf24"/></svg>`;
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  setQueryClientContext(queryClient);
  queryClient.mount();

  const uploadMutation = () => {
    if (mode === "error") return Promise.reject(new Error("Upload service unavailable"));
    return new Promise<{ id: string }>(() => undefined);
  };

  const uploadProvider: UploadProviderContext = {
    uploadMutationOptions: { mutationFn: uploadMutation },
    downloadMutationOptions: {
      mutationFn: async () => ({
        url: "https://example.com/image",
        fileName: "image.png",
        mimeType: "image/png",
      }),
    },
    downloadImageMutationOptions: {
      mutationFn: async () => ({
        url: "https://example.com/image.jpg",
        fileName: "image.jpg",
        mimeType: "image/jpeg",
      }),
    },
    copyLinkMutationOptions: {
      mutationFn: async () => ({
        shareUrl: "https://example.com/image",
        fileName: "image.png",
        mimeType: "image/png",
      }),
    },
    videoUpload: {
      create: async () =>
        Either.right({ fileUploadId: "video", uploadId: "upload", uploadUrl: "" }),
      complete: async () => Either.right({ status: "Preparing" }),
      onFailed: () => {},
    },
  };

  let container: HTMLDivElement | null = $state(null);
  let editor: Editor | null = $state(null);
  const contexts = new Map(getAllContexts());
  // svelte-ignore state_referenced_locally
  contexts.set(UPLOAD_PROVIDER_CONTEXT_KEY, uploadProvider);

  $effect(() => {
    untrack(() => {
      if (!container) return;

      editor = new TiptapEditor({
        element: container,
        editable: isEditable,
        extensions: [StarterKit, ImageNode, ImagePlaceholder.configure({ contexts }), FileHandler],
        content: {
          type: "doc",
          content: [
            {
              type: "imagePlaceholder",
              attrs: {
                id: placeholderId,
                title: "landscape.svg",
                type: "image/svg+xml",
                size: storyImage.length,
                previewUrl,
                blurhash: null,
                width: mode === "populated" ? 960 : null,
                height: mode === "populated" ? 540 : null,
              },
            },
            { type: "paragraph" },
          ],
        },
      });
      if (isEditable) {
        editor.storage.fileHandler.pendingFiles.set(
          placeholderId,
          new File([storyImage], "landscape.svg", { type: "image/svg+xml" }),
        );
      }
    });

    return () => {
      untrack(() => editor?.destroy());
    };
  });

  onDestroy(() => {
    queryClient.unmount();
  });
</script>

<div class="min-h-[240px] w-full max-w-2xl rounded-xl bg-background p-4">
  <div bind:this={container}></div>
</div>
