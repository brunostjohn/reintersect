<script lang="ts">
  import { numberAttr, stringAttr } from "@reintersect/agent-markdown-svelte";
  import { m } from "@reintersect/copy/messages";
  import { VideoAssetPlayer } from "@reintersect/tiptap-svelte";
  import { queries } from "@reintersect/zero";
  import { useZeroQuery } from "$lib/components/zero";

  interface Props {
    props: Record<string, unknown>;
  }

  const { props }: Props = $props();

  const fileUploadId = $derived(stringAttr(props.assetId));
  const startSeconds = $derived(numberAttr(props.start));
  const startMs = $derived(
    startSeconds !== undefined && startSeconds >= 0 ? Math.round(startSeconds * 1000) : undefined,
  );

  const asset = useZeroQuery(() =>
    fileUploadId === undefined ? undefined : queries.videoAssets.byFileUploadId({ fileUploadId }),
  );

  const title = $derived(asset.current?.fileUpload?.fileName ?? m.video_untitled());
</script>

{#if fileUploadId !== undefined}
  <div class="not-prose my-3">
    <VideoAssetPlayer {fileUploadId} {title} startAtMs={startMs} surface="agent_chat" />
  </div>
{/if}
