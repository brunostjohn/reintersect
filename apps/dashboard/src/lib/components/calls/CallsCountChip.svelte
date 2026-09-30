<script lang="ts">
  import Phone from "@lucide/svelte/icons/phone";
  import { m } from "@reintersect/copy/messages";
  import { Badge } from "@reintersect/ui";
  import { useCircleCalls } from "./circleCalls.svelte";

  interface Props {
    postId: string;
  }

  const { postId }: Props = $props();

  const circleCalls = useCircleCalls();

  const count = $derived(circleCalls?.countForPost(postId) ?? 0);
</script>

{#if count > 0}
  <Badge variant="secondary" class="select-none gap-1 rounded-full font-medium tabular-nums">
    <Phone class="size-3 text-muted-foreground" aria-hidden="true" />
    <span aria-hidden="true">{count}</span>
    <span class="sr-only">{m.calls_count_chip({ count })}</span>
  </Badge>
{/if}
