<script lang="ts">
  import type { Editor } from "@tiptap/core";
  import type { UploadProviderContext } from "#svelte/nodes/file/uploadProviderContext.ts";
  import { Image as ImageNode } from "@reintersect/tiptap/isomorphic";
  import { QueryClient, setQueryClientContext } from "@tanstack/svelte-query";
  import { Editor as TiptapEditor } from "@tiptap/core";
  import { StarterKit } from "@tiptap/starter-kit";
  import { getAllContexts, onDestroy, untrack } from "svelte";
  import { FileHandler } from "#svelte/nodes/file/fileHandler.ts";
  import { UPLOAD_PROVIDER_CONTEXT_KEY } from "#svelte/nodes/file/uploadProviderContext.ts";
  import { ImagePlaceholder } from "#svelte/nodes/image/imagePlaceholderNode.ts";

  interface Props {
    placeholderId: string;
    uploadProvider: UploadProviderContext;
  }

  const { placeholderId, uploadProvider }: Props = $props();

  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  setQueryClientContext(queryClient);
  queryClient.mount();

  let container: HTMLDivElement | null = $state(null);
  let editor: Editor | null = $state(null);
  const contexts = new Map(getAllContexts());
  // svelte-ignore state_referenced_locally
  contexts.set(UPLOAD_PROVIDER_CONTEXT_KEY, uploadProvider);

  export const getEditor = () => editor;

  $effect(() => {
    untrack(() => {
      if (!container) return;

      editor = new TiptapEditor({
        element: container,
        extensions: [StarterKit, ImageNode, ImagePlaceholder.configure({ contexts }), FileHandler],
        content: {
          type: "doc",
          content: [
            {
              type: "imagePlaceholder",
              attrs: {
                id: placeholderId,
                title: "image.png",
                type: "image/png",
                size: 5,
                previewUrl: "",
                blurhash: null,
                width: null,
                height: null,
              },
            },
            { type: "paragraph" },
          ],
        },
      });
      editor.storage.fileHandler.pendingFiles.set(
        placeholderId,
        new File(["image"], "image.png", { type: "image/png" }),
      );
    });

    return () => {
      untrack(() => editor?.destroy());
    };
  });

  onDestroy(() => queryClient.unmount());
</script>

<div bind:this={container}></div>
