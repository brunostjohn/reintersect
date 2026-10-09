<script lang="ts">
  import type { LayoutProps } from "./$types";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import { usePassportFeature } from "$lib/components/passport";

  const { children }: LayoutProps = $props();

  const feature = usePassportFeature();

  $effect(() => {
    if (!feature.resolved || feature.current) return;

    void goto(resolve("/"), { replaceState: true, state: { ...page.state } });
  });
</script>

{#if feature.current}
  {@render children()}
{/if}
