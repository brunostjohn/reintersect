<script lang="ts">
  import { ZERO_CONTEXT_KEY } from "@reintersect/zero-svelte";
  import { setContext, untrack } from "svelte";
  import StaticMention from "./StaticMention.svelte";

  interface Props {
    memberId: string;
    mentionId?: string;
    text?: string;
    itemType?: string;
    emoji?: string;
    contextLabel?: string;
  }

  const {
    memberId,
    mentionId = memberId,
    text = "Ada Lovelace",
    itemType = "person",
    emoji,
    contextLabel,
  }: Props = $props();

  setContext(ZERO_CONTEXT_KEY, { context: { memberId: untrack(() => memberId) } });
</script>

<StaticMention id={mentionId} {text} {itemType} {emoji} {contextLabel} />
