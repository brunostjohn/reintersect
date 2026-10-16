<script lang="ts">
  import type { ComponentRenderConfig } from "@humanspeak/svelte-render";
  import { Render } from "@humanspeak/svelte-render";

  interface Props {
    leading: ReadonlyArray<ComponentRenderConfig>;
    trailing: ReadonlyArray<ComponentRenderConfig>;
  }

  const { leading, trailing }: Props = $props();
</script>

<div data-type="uiRow" class="flex min-w-0 flex-wrap items-center gap-2">
  <div class="flex min-w-0 flex-1 basis-48 flex-wrap items-center gap-2" data-row-leading>
    {#each leading as config, index (index)}
      <div class="min-w-0 max-w-full">
        <Render of={config} />
      </div>
    {/each}
  </div>
  {#if trailing.length > 0}
    <div class="flex min-w-0 max-w-full flex-wrap items-center gap-1" data-row-trailing>
      {#each trailing as config, index (index)}
        <Render of={config} />
      {/each}
    </div>
  {/if}
</div>
