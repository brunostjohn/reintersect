<script lang="ts">
  import type { PageProps } from "./$types";
  import { MessageBoardPost, TeamWrapper } from "$lib/components/teams";
  import { eden } from "$lib/backendClient";
  import { reactiveQueryArgs } from "$lib/hooks";
  import { Skeleton } from "@reintersect/ui";
  import { ChevronLeft } from "@reintersect/ui/icons";

  const { data }: PageProps = $props();
  const postQuery = eden
    .team(reactiveQueryArgs(() => ({ slug: data.teamSlug })))
    .messageBoardPost(reactiveQueryArgs(() => ({ postId: data.postId })))
    .get.createQuery();
</script>

<TeamWrapper teamSlug={data.teamSlug}>
  <a
    href="../"
    class="mb-4 flex items-center text-sm text-muted-foreground transition-all hover:text-primary"
  >
    <ChevronLeft class="size-4" />Go back
  </a>
  {#if $postQuery.data}
    <MessageBoardPost post={$postQuery.data} teamSlug={data.teamSlug} expandComments />
  {:else}
    <Skeleton class="h-10 w-64" />
  {/if}
</TeamWrapper>
