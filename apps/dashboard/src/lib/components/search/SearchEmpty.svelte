<script lang="ts">
  import { useZeroQuery } from "$lib/components/zero";
  import { mySearches } from "@reintersect/backend/zeroSchema";

  let limit = $state<number | undefined>(undefined);
  const searchQuery = useZeroQuery((auth) => mySearches(auth, { limit }));
</script>
