<script lang="ts">
  import { useAgentConversationPrefetchIntent } from "./useAgentConversationPrefetch.svelte";

  interface Props {
    getOptions: () => { id: string | undefined; enabled: boolean };
  }

  const { getOptions }: Props = $props();

  const prefetch = useAgentConversationPrefetchIntent(() => getOptions());
</script>

<a href="/agents/test" {@attach prefetch.intent}>Open conversation</a>
