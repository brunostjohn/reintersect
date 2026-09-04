<script lang="ts">
  import DownloadIcon from "@lucide/svelte/icons/download";
  import FileIcon from "@lucide/svelte/icons/file";
  import LoaderCircleIcon from "@lucide/svelte/icons/loader-circle";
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
  const label = $derived(stringAttr(props.label) ?? "Download file");
  const view = $derived(
    messageAttachmentViews({
      attachments: (attachments?.() ?? []).filter(
        ({ fileUpload }) => fileUpload?.id === attachmentId,
      ),
      pending: [],
    })[0],
  );
  const meta = $derived(
    view === undefined ? undefined : `${view.fileName} · ${formatAttachmentSize(view.fileSize)}`,
  );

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
  <div class="border-border/70 bg-muted/30 my-3 flex items-center gap-3 rounded-2xl border p-3">
    <div class="bg-background/70 grid size-10 shrink-0 place-items-center rounded-xl">
      <FileIcon class="text-muted-foreground size-5" />
    </div>
    <div class="min-w-0 flex-1">
      <p class="truncate text-sm font-medium">{label}</p>
      {#if meta !== undefined}
        <p class="text-muted-foreground truncate text-[11px]">{meta}</p>
      {/if}
    </div>
    <Button
      size="sm"
      variant="secondary"
      class="rounded-xl"
      onclick={() => void download()}
      disabled={downloadMutation.isPending}
    >
      {#if downloadMutation.isPending}
        <LoaderCircleIcon class="size-4 animate-spin" />
      {:else}
        <DownloadIcon class="size-4" />
      {/if}
      Download
    </Button>
  </div>
{/if}
