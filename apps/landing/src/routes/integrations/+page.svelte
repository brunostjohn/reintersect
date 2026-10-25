<script lang="ts">
  import type { PageProps } from "./$types";
  import IntegrationsPage from "$lib/components/integrations/IntegrationsPage.svelte";

  const { data }: PageProps = $props();
</script>

<IntegrationsPage catalog={data} />
