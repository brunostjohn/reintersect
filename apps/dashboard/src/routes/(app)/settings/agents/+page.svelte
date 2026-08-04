<script lang="ts">
  import type { PageProps } from "./$types";
  import { AgentsOverview } from "$lib/components/ui/settings/parts/agents";
  import { useTitle } from "$lib/hooks";

  const { data }: PageProps = $props();

  useTitle((titleStore) => {
    titleStore.title = "Agents | Settings | Reintersect";
  });
</script>

<AgentsOverview />
