<script lang="ts">
  import { Members } from "$lib/components/ui/settings/parts/organisation";
  import { useTitle } from "$lib/hooks";

  useTitle((titleStore) => {
    titleStore.title = "Workspace Members | Settings | Reintersect";
  });
</script>

<Members />
