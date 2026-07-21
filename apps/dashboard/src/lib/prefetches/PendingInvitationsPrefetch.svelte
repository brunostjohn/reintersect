<script lang="ts">
  import { queries } from "@reintersect/zero";
  import { usePrefetch } from "@reintersect/zero-svelte";

  const _pendingInvitationsPrefetch = usePrefetch(() => ({
    queries: queries.orgs.pendingInvitations({ search: undefined }),
  }));
</script>
