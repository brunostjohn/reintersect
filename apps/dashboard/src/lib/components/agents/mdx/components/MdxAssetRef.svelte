<script lang="ts">
  import { intAttr, stringAttr } from "@reintersect/agent-markdown-svelte";
  import { m } from "@reintersect/copy/messages";
  import {
    formatAssetPermalinkHash,
    formatVideoTimestamp,
    videoMomentSearch,
  } from "@reintersect/effect/schema";
  import { useVideoPlayerRegistry } from "@reintersect/tiptap-svelte";
  import { getFilePreviewAnalytics, reportFilePreviewOutcome } from "@reintersect/ui/file-preview";
  import { FileTypeIcon } from "@reintersect/ui/file-type-icon";
  import { useGalleryDirectory } from "@reintersect/ui/image-gallery";
  import { queries } from "@reintersect/zero";
  import { Option } from "effect";
  import { getAttachmentContext } from "$lib/components/agents/mdx/attachmentContext";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { useZeroQuery } from "$lib/components/zero";
  import { assetDestination } from "$lib/search/assetDestination";
  import { useAssetLookup } from "$lib/search/assetLookup.svelte";

  interface Props {
    props: Record<string, unknown>;
  }

  const { props: attributes }: Props = $props();

  const auth = useAuthContext();
  const attachments = getAttachmentContext();
  const directory = useGalleryDirectory();
  const analytics = getFilePreviewAnalytics();
  const players = useVideoPlayerRegistry();

  const assetId = $derived(stringAttr(attributes.assetId)?.trim() || undefined);
  const label = $derived(stringAttr(attributes.label)?.trim() ?? "");
  const requestedPage = $derived(intAttr(attributes.page));
  const requestedTime = $derived(intAttr(attributes.time));

  const attached = $derived(
    attachments?.().find(({ fileUpload }) => assetId !== undefined && fileUpload?.id === assetId)
      ?.fileUpload ?? undefined,
  );
  const synced = useZeroQuery(() =>
    assetId === undefined || attached !== undefined
      ? undefined
      : queries.files.byId({ id: assetId }),
  );
  const searchNeeded = $derived(
    assetId !== undefined &&
      attached === undefined &&
      (synced.notFound || synced.error !== undefined),
  );
  const myCircles = useZeroQuery(() => (searchNeeded ? queries.circles.myCircles() : undefined));
  const lookup = useAssetLookup({
    auth: () => auth,
    assetId: () => assetId,
    enabled: () => searchNeeded,
    circles: () => (myCircles.current ?? []).flatMap(({ team }) => (team ? [team] : [])),
  });
  const indexed = $derived(
    lookup.current?.assetId === assetId && searchNeeded ? lookup.current : undefined,
  );

  const file = $derived(
    attached ??
      synced.current ??
      (indexed?.file && { fileName: indexed.file.title, mimeType: indexed.file.mimeType }),
  );
  const timeMs = $derived(
    requestedTime !== undefined && file?.mimeType.startsWith("video/")
      ? requestedTime * 1000
      : undefined,
  );
  const page = $derived(
    timeMs === undefined && requestedPage !== undefined && requestedPage > 0
      ? requestedPage
      : undefined,
  );
  const unresolved = $derived(
    assetId === undefined ||
      (file === undefined && searchNeeded && (indexed !== undefined || lookup.error !== undefined)),
  );

  const conversationId = $derived(
    synced.current?.agentConversationId ??
      synced.current?.agentConversationAttachment?.userMessage?.conversationId ??
      synced.current?.agentConversationAttachment?.assistantMessage?.conversationId ??
      undefined,
  );
  const href = $derived.by(() => {
    if (assetId === undefined) return;

    const destination = indexed?.file
      ? assetDestination({ ...indexed.file, page, timeMs })
      : assetDestination({ id: assetId, page, timeMs, conversationId });
    const inPage =
      timeMs === undefined
        ? formatAssetPermalinkHash({ fileUploadId: assetId, page })
        : videoMomentSearch({ fileUploadId: assetId, timeMs });

    return destination ?? inPage;
  });
  const title = $derived.by(() => {
    if (file === undefined) return;
    if (timeMs !== undefined) {
      return m.agents_mdx_asset_ref_play({
        fileName: file.fileName,
        time: formatVideoTimestamp(timeMs),
      });
    }

    return page === undefined
      ? m.agents_mdx_asset_ref_open({ fileName: file.fileName })
      : m.agents_mdx_asset_ref_open_page({ fileName: file.fileName, page });
  });

  const openInPlace = (event: MouseEvent) => {
    if (assetId === undefined || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

    if (timeMs !== undefined) {
      if (!players?.has(assetId)) return;

      event.preventDefault();
      players.seekTo(assetId, timeMs, { play: true, source: "moment_chip" });
      return;
    }

    const query = { fileId: assetId, page };
    const located = Option.fromNullable(directory).pipe(
      Option.flatMap((galleries) => galleries.locate(query)),
    );
    if (Option.isNone(located)) return;

    event.preventDefault();
    if (!located.value.gallery.openDocument(query)) return;

    reportFilePreviewOutcome(analytics, {
      event: "file_preview_opened",
      properties: {
        kind: located.value.item.document?.kind ?? "image",
        source: "agent_chat",
        trigger: "citation",
      },
    });
  };
</script>

{#if file !== undefined && href !== undefined}
  <a
    {href}
    {title}
    data-agent-asset-ref
    class="notiptap bg-muted text-muted-foreground hover:bg-muted/60 hover:text-foreground focus-visible:ring-ring mx-0.5 inline-flex max-w-[20rem] items-center gap-1.5 rounded-full px-2 py-0.5 align-middle text-xs leading-4 no-underline transition-colors focus-visible:outline-none focus-visible:ring-2"
    onclick={openInPlace}
  >
    <FileTypeIcon fileName={file.fileName} mimeType={file.mimeType} size={14} />
    <span class="text-foreground min-w-0 truncate font-medium">{file.fileName}</span>
    {#if timeMs !== undefined}
      <span class="shrink-0 tabular-nums">{formatVideoTimestamp(timeMs)}</span>
    {:else if page !== undefined}
      <span class="shrink-0 tabular-nums">{m.agents_mdx_asset_ref_page({ page })}</span>
    {/if}
    {#if label.length > 0}
      <span aria-hidden="true" class="bg-border h-3 w-px shrink-0"></span>
      <span class="min-w-0 truncate">{label}</span>
    {/if}
  </a>
{:else if unresolved}
  <span class="text-muted-foreground">{label || m.agents_mdx_asset_ref_unresolved()}</span>
{:else if label.length > 0}
  <span>{label}</span>
{/if}
