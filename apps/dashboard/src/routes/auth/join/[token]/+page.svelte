<script lang="ts">
  import type { PageProps } from "./$types";
  import DiscordJoinPage from "$lib/components/chatImport/join/DiscordJoinPage.svelte";

  const { params }: PageProps = $props();
</script>

{#key params.token}
  <DiscordJoinPage />
{/key}
