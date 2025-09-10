<script lang="ts">
  import { Skeleton, SkeletonContext } from "@reintersect/ui";
  import { ChevronLeft } from "@reintersect/ui/icons";
  import type { PageProps } from "./$types";
  import { MessageBoardPost } from "$lib/components/teams";
  import { useSession, useTitle } from "$lib/hooks";
  import { generateHTML, type JSONContent } from "@tiptap/core";
  import { getExtensions } from "@reintersect/ui/extensions";
  import { dev } from "$app/environment";
  import { useZeroQuery } from "$lib/components/zero";
  import { thisPost } from "@reintersect/backend/zeroSchema";

  const { data }: PageProps = $props();
  const session = useSession();

  const thisPostQuery = useZeroQuery(() =>
    thisPost(
      {
        memberId: $session.data?.member?.id,
        orgId: $session.data?.session?.activeOrganizationId,
        userId: $session.data?.member?.userId,
      },
      data.postId
    )
  );

  useTitle((titleStore) => {
    if (thisPostQuery.current?.title) {
      try {
        const html = generateHTML(
          thisPostQuery.current?.title as JSONContent,
          getExtensions("title", {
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

<button
  onclick={() => history.back()}
  class="text-muted-foreground hover:text-primary mb-4 flex items-center text-sm transition-all"
>
  <ChevronLeft class="size-4" />Go back
</button>

{#if thisPostQuery.current && !thisPostQuery.isFetching}
  <MessageBoardPost post={thisPostQuery.current} teamSlug={data.teamSlug} expandComments />
{:else if thisPostQuery.isFetching}
  <SkeletonContext group="messageBoardPost" timeToShowMs={1000}>
    <Skeleton class="h-[32rem] w-full" />
  </SkeletonContext>
{/if}
