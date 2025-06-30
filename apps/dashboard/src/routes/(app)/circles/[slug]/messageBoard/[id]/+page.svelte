<script lang="ts">
  import { Skeleton } from "@reintersect/ui";
  import { ChevronLeft } from "@reintersect/ui/icons";
  import type { PageProps } from "./$types";
  import { MessageBoardPost, TeamWrapper } from "$lib/components/teams";
  import { eden } from "$lib/backendClient";
  import { reactiveQueryArgs } from "$lib/hooks";

  const { data }: PageProps = $props();
  const postQuery = eden
    .team(reactiveQueryArgs(() => ({ slug: data.teamSlug })))
    .messageBoardPost(reactiveQueryArgs(() => ({ postId: data.postId })))
    .get.createQuery();
</script>

<TeamWrapper teamSlug={data.teamSlug}>
  <a
    href="../"
    class="text-muted-foreground hover:text-primary mb-4 flex items-center text-sm transition-all"
  >
    <ChevronLeft class="size-4" />Go back
  </a>
  {#if $postQuery.data}
    <MessageBoardPost post={$postQuery.data} teamSlug={data.teamSlug} expandComments />
  {:else}
    <Skeleton class="h-96 w-full" />
  {/if}
</TeamWrapper>
