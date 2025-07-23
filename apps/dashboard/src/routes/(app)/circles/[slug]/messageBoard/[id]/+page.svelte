<script lang="ts">
  import { Skeleton, SkeletonContext } from "@reintersect/ui";
  import { ChevronLeft } from "@reintersect/ui/icons";
  import type { PageProps } from "./$types";
  import { MessageBoardPost } from "$lib/components/teams";
  import { eden, queries } from "$lib/backendClient";
  import { reactiveQueryArgs } from "$lib/hooks";
  import { createQuery } from "@tanstack/svelte-query";

  const { data }: PageProps = $props();
  const options = $derived(
    queries
      .team({ slug: data.teamSlug })
      .messageBoardPost({ postId: data.postId })
      .get.queryOptions()
  );
  const postQuery = createQuery(reactiveQueryArgs(() => options));
</script>

<a
  href="../"
  class="mb-4 flex items-center text-sm text-muted-foreground transition-all hover:text-primary"
>
  <ChevronLeft class="size-4" />Go back
</a>
{#if $postQuery.data}
  <MessageBoardPost post={$postQuery.data} teamSlug={data.teamSlug} expandComments />
{:else}
  <SkeletonContext group="messageBoardPost" timeToShowMs={1000}>
    <Skeleton class="h-[32rem] w-full" />
  </SkeletonContext>
{/if}
