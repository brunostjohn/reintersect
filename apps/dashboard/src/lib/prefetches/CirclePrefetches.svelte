<script lang="ts">
  import {
    getInitialCircleFeedCursorQuery,
    getInitialCircleFeedQuery,
    queries,
  } from "@reintersect/zero";
  import { usePrefetch } from "@reintersect/zero-svelte";

  interface Props {
    slug: string;
    teamId: string;
  }

  const { slug, teamId }: Props = $props();

  const _thisCirclePrefetch = usePrefetch(() => ({
    queries: queries.circles.thisCircle({ circleSlug: slug }),
  }));

  const _meMemberPrefetch = usePrefetch(() => ({
    queries: queries.circles.meMember({ teamSlug: slug }),
  }));

  const _circleFeedPrefetch = usePrefetch(() => ({
    queries: getInitialCircleFeedQuery({ teamId }),
  }));

  const _circleFeedCursorsPrefetch = usePrefetch(() => ({
    queries: getInitialCircleFeedCursorQuery({ teamId }),
  }));
</script>
