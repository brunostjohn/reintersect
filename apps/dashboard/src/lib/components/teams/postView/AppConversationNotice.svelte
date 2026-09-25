<script lang="ts">
  import { isUnpromotedAppConversation } from "$lib/components/teams/apps/appConversation";
  import DiscussButton from "$lib/components/teams/apps/DiscussButton.svelte";

  interface AppConversationNoticePost {
    readonly id: string;
    readonly appStreamId: string | null;
    readonly promotedAt: number | null;
    readonly author?: { readonly appStream?: { readonly name: string } | null } | null;
  }

  interface Props {
    post: AppConversationNoticePost;
  }

  const { post }: Props = $props();
</script>

{#if isUnpromotedAppConversation(post)}
  <div class="flex items-center gap-3 text-[13px] text-muted-foreground">
    <p class="min-w-0 flex-1">
      Only people subscribed to {post.author?.appStream?.name ?? "this app"} are notified about
      this. Everyone in the circle can see it.
    </p>
    <DiscussButton postId={post.id} alwaysVisible />
  </div>
{/if}
