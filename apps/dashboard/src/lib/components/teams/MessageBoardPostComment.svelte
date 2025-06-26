<script lang="ts">
  import { Avatar, cn } from "@reintersect/ui";
  import momentInstance from "moment";
  import type { JSONContent } from "@tiptap/core";
  import { useIntersectionObserver } from "runed";
  import type { InferOutput } from "$lib/backendClient";
  import { Tiptap } from "@reintersect/ui";
  import { LoaderCircle } from "@reintersect/ui/icons";
  import { useSession } from "$lib/hooks";
  import OwnCommentDropdown from "./OwnCommentDropdown.svelte";

  interface Props {
    comment: Exclude<
      InferOutput["team"][":slug"]["messageBoardPost"][":postId"]["infiniteComments"]["get"]["comments"][number],
      Response
    > & { isPending: boolean };
    teamSlug: string;
    postId: string;
    isSecondToLastPage: boolean;
    isLastComment: boolean;
    fetchMore: () => void;
  }

  const { comment, teamSlug, postId, isSecondToLastPage, isLastComment, fetchMore }: Props =
    $props();

  const getTimeDisplay = (date: string | Date) => {
    const now = momentInstance();
    const postDate = momentInstance(date);
    const diffInDays = now.diff(postDate, "days");

    return diffInDays >= 2 ? postDate.format("MMM D, YYYY") : postDate.fromNow();
  };

  let moment = $state(getTimeDisplay(comment.createdAt));
  let containerDiv = $state<HTMLDivElement | null>(null);
  let isVisible = $state(false);

  useIntersectionObserver(
    () => containerDiv,
    (entries) => {
      const entry = entries[0];
      if (!entry) return;
      isVisible = entry.isIntersecting;

      if (isVisible && isLastComment && !isSecondToLastPage) {
        fetchMore();
      }
    }
  );

  const session = useSession();
  const isOwnComment = $derived(
    comment.isPending ? true : session?.user?.id === comment.author.user.id
  );

  $effect(() => {
    const now = momentInstance();
    const postDate = momentInstance(comment.createdAt);
    const diffInDays = now.diff(postDate, "days");

    // Only set up interval for relative times (less than 2 days old) and when visible
    if (diffInDays < 2 && isVisible) {
      const interval = setInterval(() => {
        moment = getTimeDisplay(comment.createdAt);
      }, 1000);
      return () => clearInterval(interval);
    }
  });

  const imageUrl = $derived(
    comment.isPending ? session?.user?.image : comment.author.user.imageUrl
  );
  const firstName = $derived(
    comment.isPending ? session?.user?.firstName : comment.author.user.firstName
  );
  const lastName = $derived(
    comment.isPending ? session?.user?.lastName : comment.author.user.lastName
  );
</script>

<div
  class={cn(
    "flex items-start gap-2 px-4 py-2",
    comment.isPending && "pointer-events-none animate-pulse"
  )}
  bind:this={containerDiv}
>
  <Avatar.Root class="my-auto">
    <Avatar.Image src={imageUrl} />
    <Avatar.Fallback class="">
      {firstName?.[0]}{lastName?.[0]}
    </Avatar.Fallback>
  </Avatar.Root>
  <div class="flex w-full flex-col">
    <div class="flex w-full flex-row justify-between">
      <p class="my-auto text-xs font-semibold">
        {firstName}
        {lastName}
      </p>
      <div class="flex items-center gap-2">
        <p class="text-muted-foreground text-xs">
          {#if comment.isPending}
            <LoaderCircle class="size-4 animate-spin" />
          {:else}
            {moment}
          {/if}
        </p>
        {#if isOwnComment && !comment.isPending}
          <OwnCommentDropdown {comment} {teamSlug} {postId} />
        {/if}
      </div>
    </div>
    <div>
      {#key comment.content}
        <Tiptap json={comment.content as JSONContent} editable={false} autofocus={false} />
      {/key}
    </div>
  </div>
</div>
