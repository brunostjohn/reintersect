<script lang="ts">
  import type { PageProps } from "./$types";
  import Sticker from "@lucide/svelte/icons/sticker";
  import { queries } from "@reintersect/backend/zero";
  import { NotificationKeys } from "@reintersect/effect/schema";
  import { getSvelteExtensions } from "@reintersect/tiptap/svelte";
  import { generateHTML, type JSONContent } from "@tiptap/core";
  import { PostSkeleton, PostView } from "$lib/components/teams/postView";
  import { useZeroQuery } from "$lib/components/zero";
  import { useNotificationRead, useTitle } from "$lib/hooks";

  const { data }: PageProps = $props();
  const { postId, teamSlug } = $derived(data);

  const thisPostQuery = useZeroQuery(() => queries.posts.thisPost({ postId }));

  useNotificationRead(() => NotificationKeys.post(postId));

  useTitle((titleStore) => {
    if (thisPostQuery.current?.title) {
      try {
        const html = generateHTML(
          thisPostQuery.current?.title as JSONContent,
          getSvelteExtensions({
            type: "title",
            contexts: new Map(),
            config: {
              editable: false,
            },
          }),
        ).replace(/<[^>]+>/g, "");

        titleStore.title = `${html} | ${thisPostQuery.current?.team?.emoji}${thisPostQuery.current?.team?.name} | Reintersect`;
      } catch {
        // Title generation is best-effort; leave the existing title unchanged on malformed content.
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
  <PostView post={thisPostQuery.current} {teamSlug} />
{:else if thisPostQuery?.details?.type === "complete" && !thisPostQuery.current}
  <div class="z-0 h-full max-h-full min-h-full w-full max-w-full overflow-x-hidden">
    <div class="flex h-[400px] flex-col items-center justify-center gap-2">
      <Sticker class="size-10 text-muted-foreground" />
      <p class="max-w-sm text-center text-muted-foreground">
        This post does not exist or has been deleted.
      </p>
    </div>
  </div>
{:else if !thisPostQuery.current}
  <PostSkeleton />
{/if}
