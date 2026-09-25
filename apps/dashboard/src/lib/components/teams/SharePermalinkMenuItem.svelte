<script lang="ts">
  import Share2 from "@lucide/svelte/icons/share-2";
  import { DropdownContextMenu } from "@reintersect/ui";
  import { onMount } from "svelte";
  import { sharePermalink, supportsNativeShare } from "$lib/sharing";

  interface Props {
    getShareData: () => ShareData;
    label: string;
    onShared?: () => void;
  }

  const { getShareData, label, onShared }: Props = $props();

  let supported = $state(false);

  onMount(() => {
    supported = supportsNativeShare();
  });

  const handleShare = () => {
    sharePermalink(getShareData(), { onShared });
  };
</script>

{#if supported}
  <DropdownContextMenu.Item closeOnSelect onSelect={handleShare}>
    <Share2 class="mr-2 size-4" />
    {label}
  </DropdownContextMenu.Item>
{/if}
