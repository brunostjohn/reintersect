<script lang="ts">
  import { queries } from "@reintersect/zero";
  import { useSlackImportFlag } from "$lib/components/slackImport/useSlackImportFlag.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import SlackArchiveEntry from "./SlackArchiveEntry.svelte";

  interface Props {
    slug: string;
    placement?: "sidebar" | "inline";
    class?: string;
  }

  const { slug, placement = "inline", class: className }: Props = $props();

  const slackImportFlag = useSlackImportFlag();

  const channelsQuery = useZeroQuery(() =>
    slackImportFlag.flagValue
      ? queries.slackArchive.circleChannels({ circleSlug: slug })
      : undefined,
  );

  const channels = $derived(channelsQuery.current ?? []);
  const hasArchive = $derived(channels.some((channel) => channel.messagesImported > 0));
</script>

{#if slackImportFlag.flagValue && hasArchive}
  <div class={className}>
    <SlackArchiveEntry {slug} {channels} {placement} />
  </div>
{/if}
