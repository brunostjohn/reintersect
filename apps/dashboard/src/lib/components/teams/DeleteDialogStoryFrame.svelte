<script lang="ts">
  import type { ZeroMutationErrorReporter } from "@reintersect/zero-svelte";
  import { setIsPhoneContext } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { setContext } from "svelte";
  import { setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import DeleteReplyDialog from "$lib/components/teams/postView/DeleteReplyDialog.svelte";
  import DeletePostDialog from "./DeletePostDialog.svelte";

  interface Props {
    kind: "reply" | "conversation";
    viewerIsAuthor?: boolean;
  }

  const { kind, viewerIsAuthor = false }: Props = $props();

  const queryClient = new QueryClient();
  const session = { memberId: "member-story", orgId: "org-story", userId: "user-story" };
  const authorId = $derived(viewerIsAuthor ? session.memberId : "member-author");
  let open = $state(true);

  setIsPhoneContext();
  setContext(AUTH_CTX_KEY, session);
  setContext<ZeroMutationErrorReporter>(Symbol.for("zero-mutation-reporter"), () => undefined);
  setStoryZero(() => ({ current: undefined, details: UNKNOWN }));
</script>

<QueryClientProvider client={queryClient}>
  <div class="min-h-72 bg-background p-6 text-foreground">
    {#if kind === "reply"}
      <DeleteReplyDialog
        bind:open
        replyId="reply-story"
        {authorId}
        authorName="Ana Lima"
        onDeleted={() => undefined}
      />
    {:else}
      <DeletePostDialog
        bind:open
        postId="post-story"
        teamSlug="design"
        {authorId}
        authorName="Ana Lima"
      />
    {/if}
  </div>
</QueryClientProvider>
