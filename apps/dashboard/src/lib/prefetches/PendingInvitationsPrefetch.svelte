<script lang="ts">
  import { queries } from "@reintersect/backend/zero";
  import { usePrefetch } from "$lib/hooks";

  const _pendingInvitationsPrefetch = usePrefetch(() => ({
    queries: queries.orgs.pendingInvitations({ search: undefined }),
    ttl: "10m",
  }));
</script>
