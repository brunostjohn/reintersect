<script lang="ts">
  import { onMount } from "svelte";
  import { ConversationCore } from "./conversationCore.svelte";

  interface Props {
    id?: string;
    oncore: (core: ConversationCore) => void;
  }

  const { id, oncore }: Props = $props();

  const core = new ConversationCore({
    id: () => id,
    resetToken: () => 0,
    onSessionReset: () => {},
    onScrollToEnd: () => {},
  });

  onMount(() => oncore(core));
</script>

<span>{core.conversationId}</span>
