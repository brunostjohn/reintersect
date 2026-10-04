<script lang="ts">
  import type { ChatImportProvider } from "$lib/components/chatImport/types";
  import { setAppShellContext } from "$lib/stores/appShell.svelte";
  import { STORY_CIRCLE_SLUG } from "./archiveStoryFixtures";
  import ChatArchivePage from "./ChatArchivePage.svelte";

  interface Props {
    provider: ChatImportProvider;
    width?: string;
  }

  const { provider, width = "w-full" }: Props = $props();

  const appShell = setAppShellContext();
</script>

<div bind:this={appShell.mainContent} class="h-[40rem] {width} max-w-full overflow-y-auto">
  <ChatArchivePage slug={STORY_CIRCLE_SLUG} {provider} />
</div>
