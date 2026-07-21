<script lang="ts">
  import { ApiKeys } from "$lib/components/ui/settings/parts/developer";
  import { useTitle } from "$lib/hooks";

  useTitle((titleStore) => {
    titleStore.title = "API Keys | Settings | Reintersect";
  });
</script>

<ApiKeys />
