<script lang="ts">
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { readRememberedCirclePane } from "$lib/preferences/circlePaneMemory";
  import { useCirclePanePrefetch } from "$lib/prefetches/useCirclePanePrefetch.svelte";
  import { INTENT_PREFETCH_TTL } from "$lib/prefetches/usePrefetchIntent.svelte";

  interface Props {
    teamId: string;
  }

  const { teamId }: Props = $props();

  const auth = useAuthContext();

  const remembered = $derived(
    readRememberedCirclePane({ userId: auth.userId, orgId: auth.orgId, teamId }),
  );

  useCirclePanePrefetch(() => ({
    target: remembered?.kind === "conversation" ? { teamId, postId: remembered.postId } : undefined,
    ttl: INTENT_PREFETCH_TTL,
  }));
</script>
