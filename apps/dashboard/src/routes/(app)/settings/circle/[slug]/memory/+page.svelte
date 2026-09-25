<script lang="ts">
  import type { PageProps } from "./$types";
  import { m } from "@reintersect/copy/messages";
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import { CircleSettingsMemory } from "$lib/components/ui/settings/parts/circle";
  import { useAgentMemoryFeature, useTitle } from "$lib/hooks";

  const { data }: PageProps = $props();

  const memoryFeature = useAgentMemoryFeature();

  useTitle((titleStore) => {
    titleStore.title = m.settings_circle_memory_page_title();
  });

  $effect(() => {
    if (memoryFeature.current || !memoryFeature.resolved) return;

    void goto(`/settings/circle/${data.slug}`, { replaceState: true, state: { ...page.state } });
  });
</script>

{#if memoryFeature.current}
  <CircleSettingsMemory slug={data.slug} />
{/if}
