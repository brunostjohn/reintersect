<script lang="ts">
  import { queries } from "@reintersect/zero";
  import { usePrefetch } from "@reintersect/zero-svelte";

  interface Props {
    slug: string;
  }

  const { slug }: Props = $props();

  const _thisCirclePrefetch = usePrefetch(() => ({
    queries: queries.circles.thisCircle({ circleSlug: slug }),
  }));

  const _meMemberPrefetch = usePrefetch(() => ({
    queries: queries.circles.meMember({ teamSlug: slug }),
  }));

  const _postsInCirclePrefetch = usePrefetch(() => ({
    queries: queries.circles.postsInCircle({
      circleSlug: slug,
      limit: 20,
      dir: "backward",
    }),
  }));
</script>
