<script lang="ts">
  import { General } from "$lib/components/ui/settings/parts/organisation";
  import { useTitle } from "$lib/hooks";

  useTitle((titleStore) => {
    titleStore.title = "Workspace | Settings | Reintersect";
  });
</script>

<General />
