<script lang="ts">
  import { queries } from "@reintersect/zero";
  import { useZeroQuery } from "$lib/components/zero";
  import AppSourceRepository from "./AppSourceRepository.svelte";
  import { STORY_APP_ID } from "./storyApps";

  const appQuery = useZeroQuery(() => queries.apps.byId({ appId: STORY_APP_ID }));

  const app = $derived(appQuery.current);
</script>

<div class="mx-auto w-full max-w-[704px] px-4 py-10 sm:px-10">
  {#if app?.sourceRepository}
    <AppSourceRepository {app} repository={app.sourceRepository} />
  {/if}
</div>
