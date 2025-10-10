<script lang="ts">
  import { Profile } from "$lib/components/ui/settings/parts/user";
  import { useTitle } from "$lib/hooks";

  useTitle((titleStore) => {
    titleStore.title = "Settings | Reintersect";
  });
</script>

<Profile />
