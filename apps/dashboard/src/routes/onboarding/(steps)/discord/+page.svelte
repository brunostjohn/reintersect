<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import DiscordStep from "$lib/components/chatImport/discord/wizard/DiscordStep.svelte";
  import { useTitle } from "$lib/hooks";

  useTitle((titleStore) => {
    titleStore.title = m.chat_import_discord_connect_page_title();
  });
</script>

<DiscordStep />
