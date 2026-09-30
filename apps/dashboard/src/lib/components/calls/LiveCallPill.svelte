<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { Badge } from "@reintersect/ui";
  import { useCircleCalls } from "./circleCalls.svelte";

  interface Props {
    postId: string;
  }

  const { postId }: Props = $props();

  const circleCalls = useCircleCalls();

  const call = $derived(circleCalls?.liveForPost(postId));
</script>

{#if call && call.presentCount > 0}
  <Badge variant="secondary" class="select-none gap-1.5 rounded-full font-medium tabular-nums">
    <span class="size-1.5 rounded-full bg-brand-600 dark:bg-brand-300" aria-hidden="true"></span>
    {m.calls_live_pill({ count: call.presentCount })}
  </Badge>
{/if}
