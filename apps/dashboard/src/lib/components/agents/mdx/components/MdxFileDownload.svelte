<script lang="ts">
  import DownloadIcon from "@lucide/svelte/icons/download";
  import FileIcon from "@lucide/svelte/icons/file";
  import LoaderCircleIcon from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { createMutation } from "@tanstack/svelte-query";
  import { Effect } from "effect";
  import { toast } from "svelte-sonner";
  import { getAttachmentContext } from "$lib/components/agents/mdx/attachmentContext";
  import { stringAttr } from "$lib/components/agents/mdx/attrs";
  import MessageAttachments from "$lib/components/agents/messages/MessageAttachments.svelte";
  import {
    ATTACHMENT_DOWNLOAD_FAILED,
    formatAttachmentSize,
    isImageAttachmentView,
    messageAttachmentViews,
  } from "$lib/components/agents/model";
  import { AgentAttachmentClient, eq } from "$lib/effect";

  interface Props {
    props: Record<string, unknown>;
  }

  const { props }: Props = $props();

  const attachments = getAttachmentContext();

  const attachmentId = $derived(stringAttr(props.attachmentId));
  const fallbackLabel = $derived(stringAttr(props.label) ?? m.common_labels_file());
  const view = $derived(
    messageAttachmentViews({
      attachments: (attachments?.() ?? []).filter(
        ({ fileUpload }) => fileUpload?.id === attachmentId,
      ),
      pending: [],
    })[0],
  );
  const label = $derived(view?.fileName ?? fallbackLabel);
  const meta = $derived(view === undefined ? undefined : formatAttachmentSize(view.fileSize));

  const downloadMutation = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["downloadAgentAttachment", attachmentId],
      mutationFn: Effect.fnUntraced(function* (id: string) {
        const client = yield* AgentAttachmentClient;

        return yield* client.download(id);
      }),
    }),
  );

  const download = async () => {
    if (attachmentId === undefined || downloadMutation.isPending) return;

    const result = await downloadMutation.mutateAsync(attachmentId).catch(() => undefined);

    if (result === undefined) {
      toast.error(ATTACHMENT_DOWNLOAD_FAILED);
      return;
    }

    const anchor = document.createElement("a");

    anchor.href = result.url;
    anchor.download = result.fileName;
    anchor.rel = "noopener";
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
  };
</script>

{#if view !== undefined && isImageAttachmentView(view)}
  <MessageAttachments views={[view]} align="start" class="my-3" />
{:else if attachmentId !== undefined}
  <div
    class="not-prose border-border/70 bg-muted/30 my-3 flex w-fit max-w-full items-center gap-3 rounded-xl border p-3"
  >
    <div class="bg-background/70 grid size-10 shrink-0 place-items-center rounded-xl">
      <FileIcon class="text-muted-foreground size-5" />
    </div>
    <div class="flex min-w-0 max-w-64 flex-1 flex-col gap-0.5">
      <span class="truncate text-sm leading-5 font-medium" title={label}>{label}</span>
      {#if meta !== undefined}
        <span class="text-muted-foreground truncate text-xs leading-4" title={meta}>{meta}</span>
      {/if}
    </div>
    <Button
      size="icon"
      variant="secondary"
      class="ml-1 size-9 shrink-0 rounded-full"
      aria-label={m.common_actions_download_file({ fileName: view?.fileName ?? label })}
      onclick={() => void download()}
      disabled={downloadMutation.isPending}
    >
      {#if downloadMutation.isPending}
        <LoaderCircleIcon class="size-4 animate-spin" />
      {:else}
        <DownloadIcon class="size-4" />
      {/if}
    </Button>
  </div>
{/if}
