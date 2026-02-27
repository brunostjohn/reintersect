<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import { queries } from "@reintersect/backend/zero";
  import Reply from "./Reply.svelte";

  import { useAuthContext } from "$lib/components/AuthGuard.svelte";
  import { Button } from "@reintersect/ui";
  import { useZero } from "$lib/components/zero";
  import ReplyCounter from "./ReplyCounter.svelte";
  import { createId } from "@paralleldrive/cuid2";
  import { mutators } from "@reintersect/backend/zero";

  interface Props {
    post: NonNullable<QueryResultType<typeof queries.posts.thisPost>>;
    teamSlug: string;
  }

  const { post, teamSlug }: Props = $props();

  const auth = useAuthContext();
  const isSubscribed = $derived(
    post.subscribers?.teamMember?.memberId === auth.memberId &&
      post.subscribers?.receiveNotifications
  );

  const z = useZero();

  const handleSubscribe = async () => {
    z.mutate(
      mutators.post.subscribeComments({
        postId: post.id,
        id: createId(),
        receiveNotifications: true,
      })
    );
  };
  const handleUnsubscribe = async () => {
    z.mutate(
      mutators.post.subscribeComments({
        postId: post.id,
        id: createId(),
        receiveNotifications: false,
      })
    );
  };
</script>

<div class="flex flex-col gap-6">
  <div class="-mb-2 flex items-center gap-3">
    <p class="text-lg font-semibold">Activity</p>

    <ReplyCounter {post} />

    <Button
      variant="ghost"
      size="sm"
      class="ml-auto text-muted-foreground hover:text-primary"
      onclick={isSubscribed ? handleUnsubscribe : handleSubscribe}
    >
      {#if isSubscribed}
        Unsubscribe
      {:else}
        Subscribe
      {/if}
    </Button>
  </div>

  {#if post?.comments}
    {#each post.comments.filter((comment) => !comment.repliesToId) as reply (reply.id)}
      <Reply {reply} {teamSlug} />
    {/each}
  {/if}
</div>
