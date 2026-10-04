<script lang="ts">
  import type { PageProps } from "./$types";
  import ChatArchivePage from "$lib/components/chatArchive/ChatArchivePage.svelte";

  const { data }: PageProps = $props();
</script>

<ChatArchivePage slug={data.slug} provider="discord" />
