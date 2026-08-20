<script lang="ts">
  import { ZERO_CONTEXT_KEY } from "@reintersect/zero-svelte";
  import { setContext, untrack } from "svelte";
  import StaticMention from "./StaticMention.svelte";

  interface Props {
    memberId: string;
    mentionId?: string;
  }

  const { memberId, mentionId = memberId }: Props = $props();

  setContext(ZERO_CONTEXT_KEY, { context: { memberId: untrack(() => memberId) } });
</script>

<StaticMention id={mentionId} text="Ada Lovelace" itemType="person" />
