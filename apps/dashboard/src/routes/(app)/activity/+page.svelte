<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { goto } from "$app/navigation";
  import { ActivitySurface } from "$lib/components/activity";
  import { useTitle } from "$lib/hooks";
  import { useCircleChatFlag } from "$lib/hooks/useCircleChatFlag.svelte";

  const flag = useCircleChatFlag();

  useTitle((titleStore) => {
    titleStore.title = m.activity_title();
  });

  $effect(() => {
    if (flag.resolved && flag.flagValue === false) void goto("/", { replaceState: true });
  });
</script>

{#if flag.flagValue === true}
  <div class="h-full min-h-0 w-full">
    <ActivitySurface />
  </div>
{/if}
