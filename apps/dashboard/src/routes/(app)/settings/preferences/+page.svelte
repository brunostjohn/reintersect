<script lang="ts">
  import { Preferences } from "$lib/components/ui/settings/parts/user";
  import { useTitle } from "$lib/hooks";

  useTitle((titleStore) => {
    titleStore.title = "Preferences | Settings | Reintersect";
  });
</script>

<Preferences />
