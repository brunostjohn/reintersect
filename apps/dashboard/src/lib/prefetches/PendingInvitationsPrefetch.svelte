<script lang="ts">
  import { queries } from "@reintersect/zero";
  import { usePrefetch } from "$lib/hooks";

  const _pendingInvitationsPrefetch = usePrefetch(() => ({
    queries: queries.orgs.pendingInvitations({ search: undefined }),
  }));
</script>
