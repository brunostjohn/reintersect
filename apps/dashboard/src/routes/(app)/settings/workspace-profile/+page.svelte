<script lang="ts">
  import { WorkspaceProfile } from "$lib/components/ui/settings/parts/user";
  import { useTitle } from "$lib/hooks";

  useTitle((titleStore) => {
    titleStore.title = "Workspace Profile | Settings | Reintersect";
  });
</script>

<WorkspaceProfile />
