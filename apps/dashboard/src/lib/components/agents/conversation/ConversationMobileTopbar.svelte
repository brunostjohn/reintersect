<script lang="ts">
  import type { Snippet } from "svelte";
  import type { ConversationCore } from "./conversationCore.svelte";
  import { useInlineRename } from "$lib/components/agents/hooks";
  import { MOBILE_ACTION_CLASS } from "$lib/components/mobileTopbar";
  import ConversationMenu from "./ConversationMenu.svelte";
  import ConversationTitle from "./ConversationTitle.svelte";

  interface Props {
    core: ConversationCore;
    trailing?: Snippet;
  }

  const { core, trailing }: Props = $props();

  const rename = useInlineRename(() => ({
    id: core.conversationId,
    title: core.convo.current?.title,
  }));
</script>

<div class="flex min-w-0 flex-1 items-center gap-1">
  <ConversationTitle {core} {rename} surface="mobile" />
  <ConversationMenu {core} {rename} withShare class={MOBILE_ACTION_CLASS} />
  {@render trailing?.()}
</div>
