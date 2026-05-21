<script lang="ts">
  import { queries } from "@reintersect/backend/zero";
  import { usePrefetch } from "$lib/hooks";

  interface Props {
    slug: string;
  }

  const { slug }: Props = $props();

  const _thisCirclePrefetch = usePrefetch(() => ({
    queries: queries.circles.thisCircle({ circleSlug: slug }),
    ttl: "10m",
  }));

  const _meMemberPrefetch = usePrefetch(() => ({
    queries: queries.circles.meMember({ teamSlug: slug }),
    ttl: "10m",
  }));

  const _postsInCirclePrefetch = usePrefetch(() => ({
    queries: queries.circles.postsInCircle({
      circleSlug: slug,
      limit: 20,
      dir: "backward",
    }),
    ttl: "10m",
  }));
</script>
