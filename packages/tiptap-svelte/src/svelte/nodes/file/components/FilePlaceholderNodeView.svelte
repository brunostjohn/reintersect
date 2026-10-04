<script lang="ts">
  import type { NodeViewProps } from "@tiptap/core";
  import { LoaderCircle, RefreshCcw, XCircle } from "@lucide/svelte/icons";
  import { m } from "@reintersect/copy/messages";
  import {
    countPdfPages,
    filePreviewKind,
    textPreviewFormat,
    textPreviewPrefix,
  } from "@reintersect/ui/file-preview";
  import { FileTypeIcon } from "@reintersect/ui/file-type-icon";
  import { cn } from "@reintersect/ui/utils";
  import { createMutation } from "@tanstack/svelte-query";
  import { Effect, Exit, Option } from "effect";
  import { DEV } from "esm-env";
  import { getAbortSignal, getContext, untrack } from "svelte";
  import { toast } from "svelte-sonner";
  import NodeViewWrapper from "#lib/svelte/NodeViewWrapper.svelte";
  import {
    UPLOAD_PROVIDER_CONTEXT_KEY,
    type UploadProviderContext,
  } from "#svelte/nodes/file/uploadProviderContext.ts";
  import { invariant } from "#svelte/utils.ts";
  import ActionButton from "./ActionButton.svelte";

  const { node, selected, editor }: NodeViewProps = $props();

  const { id, title, type, size } = $derived(node.attrs) as {
    id: string;
    title: string;
    type: string;
    size: number;
  };

  const uploadProvider = getContext<UploadProviderContext | undefined>(UPLOAD_PROVIDER_CONTEXT_KEY);
  invariant(uploadProvider, "Upload provider context not found");
  const uploadMutation = createMutation(() => uploadProvider.uploadMutationOptions);

  const getFile = () => editor.storage.fileHandler?.pendingFiles.get(id);

  const countPages = (file: File) =>
    Effect.tryPromise(() => file.arrayBuffer())
      .pipe(
        Effect.flatMap((buffer) => countPdfPages(new Uint8Array(buffer))),
        Effect.timeout("10 seconds"),
        Effect.when(() => filePreviewKind({ fileName: file.name, mimeType: file.type }) === "pdf"),
        Effect.runPromiseExit,
      )
      .then(Exit.match({ onFailure: () => undefined, onSuccess: Option.getOrUndefined }));

  const capturePreview = (file: File) =>
    Effect.gen(function* () {
      const format = yield* textPreviewFormat({ fileName: title, mimeType: type, size: file.size });
      const buffer = yield* Effect.tryPromise(() => file.arrayBuffer());
      const preview = yield* textPreviewPrefix(new Uint8Array(buffer), {
        delimited: format === "delimited",
      });

      return preview.text;
    })
      .pipe(Effect.timeout("10 seconds"), Effect.runPromiseExit)
      .then(Exit.getOrElse(() => undefined));

  const upload = (file: File, abortSignal?: AbortSignal) => {
    const pages = countPages(file);
    const preview = capturePreview(file);

    uploadMutation.mutate(
      { file, abortSignal },
      {
        onSuccess: async ({ id: uploadedId }) => {
          toast.success(m.editor_file_upload_success());
          const [pageCount, previewText] = await Promise.all([pages, preview]);
          if (editor.isDestroyed) return;
          editor.commands.replaceFilePlaceholder(id, {
            id: uploadedId,
            title,
            type,
            size,
            pages: pageCount,
            preview: previewText,
          });
          editor.storage.fileHandler?.pendingFiles.delete(id);
        },
        onError: (error) => {
          toast.error(m.editor_file_upload_failed(), {
            description: DEV ? error.message : m.editor_file_upload_failed(),
          });
        },
      },
    );
  };

  $effect(() => {
    untrack(() => {
      if (!editor.isEditable) return;
      const file = getFile();

      if (!file) {
        toast.error(m.editor_file_upload_state_lost(), {
          description: title,
        });
        return;
      }
      upload(file, getAbortSignal());
    });
  });

  const onRetry = () => {
    const file = getFile();
    if (!file) return;
    upload(file);
  };
</script>

<NodeViewWrapper class="relative w-full max-w-md py-2 leading-none">
  <div
    contenteditable="false"
    class={cn(
      "group/node-file flex items-center gap-3 rounded-lg border border-border bg-muted/50 px-3 py-2",
      {
        "outline outline-2 outline-offset-1 outline-primary": selected,
        "outline outline-2 outline-offset-1 outline-red-500": uploadMutation.isError,
      }
    )}
  >
    <FileTypeIcon fileName={title} mimeType={type} size={20} class="file-icon" />

    <div class="flex min-w-0 flex-1 flex-col items-start gap-0.5">
      <div class="file-name w-full truncate text-left text-sm">{title}</div>
      {#if uploadMutation.isPending}
        <div class="flex items-center gap-2 text-xs text-muted-foreground">
          <LoaderCircle class="size-4 animate-spin" />
          <span>{m.editor_upload_uploading()}</span>
        </div>
      {:else if uploadMutation.isError}
        <div class="flex items-center gap-2 text-xs text-muted-foreground">
          <XCircle class="size-4 text-red-500" />
          <span>{m.editor_file_upload_failed()}</span>
        </div>
      {/if}
    </div>

    <div class="ml-auto flex shrink-0 flex-row gap-1 pl-2">
      {#if uploadMutation.isError}
        <ActionButton onclick={onRetry} tooltip={m.editor_upload_retry()}>
          <RefreshCcw class="size-4" />
        </ActionButton>
      {/if}
    </div>
  </div>
</NodeViewWrapper>
