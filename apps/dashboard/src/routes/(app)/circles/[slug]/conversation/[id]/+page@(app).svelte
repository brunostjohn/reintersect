<script lang="ts">
  import { Skeleton, SkeletonContext } from "@reintersect/ui";
  import type { PageProps } from "./$types";
  import { useTitle } from "$lib/hooks";
  import { generateHTML, type JSONContent } from "@tiptap/core";
  import { getExtensions } from "@reintersect/ui/extensions";
  import { dev } from "$lib/utils";
  import { useZeroQuery } from "$lib/components/zero";
  import { queries } from "@reintersect/backend/zeroSchema";
  import { PostView } from "$lib/components/teams/postView";
  import { Sticker } from "@reintersect/ui/icons";

  const { data }: PageProps = $props();
  const { postId, teamSlug } = $derived(data);

  const thisPostQuery = useZeroQuery((ctx) =>
    queries.posts.thisPost({ memberId: ctx.memberId, postId: postId })
  );

  useTitle((titleStore) => {
    if (thisPostQuery.current?.title) {
      try {
        const html = generateHTML(
          thisPostQuery.current?.title as JSONContent,
          getExtensions("title", new Map(), {
            editable: false,
            autofocus: false,
            smallerHeadings: true,
            disableDragHandle: true,
            disableDefaultExtensions: false,
          })
        ).replace(/<[^>]+>/g, "");

        titleStore.title = `${html} | ${thisPostQuery.current?.team?.emoji}${thisPostQuery.current?.team?.name} | Reintersect`;
      } catch (error) {
        if (dev) console.error(error);
      }
    }
  });
</script>

<!-- <button
  onclick={() => history.back()}
  class="text-muted-foreground hover:text-primary mb-4 flex items-center text-sm transition-all"
>
  <ChevronLeft class="size-4" />Go back
</button> -->

{#if thisPostQuery.current}
  <!-- <MessageBoardPost post={thisPostQuery.current} teamSlug={data.teamSlug} expandComments /> -->
  <PostView post={thisPostQuery.current} {teamSlug} />
{:else if thisPostQuery?.details?.type === "complete" && !thisPostQuery.current}
  <div class="z-0 h-full max-h-full min-h-full w-full max-w-full overflow-y-auto overflow-x-hidden">
    <div class="flex h-[400px] flex-col items-center justify-center gap-2">
      <Sticker class="size-10 text-muted-foreground" />
      <p class="max-w-sm text-center text-muted-foreground">
        This post does not exist or has been deleted.
      </p>
    </div>
  </div>
{:else if !thisPostQuery.current}
  <SkeletonContext group="messageBoardPost" timeToShowMs={1000}>
    <Skeleton class="h-[32rem] w-full" />
  </SkeletonContext>
{/if}
