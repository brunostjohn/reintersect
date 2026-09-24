<script module lang="ts">
  const STORY_POST_ID = "post-reply-menu-story";
  const STORY_TEAM_ID = "team-reply-menu-story";
  const STORY_REPLY_ID = "reply-menu-story";
  const STORY_ROOT_REPLY_ID = "reply-menu-story-root";
  const STORY_OTHER_USER_ID = "user-morgan";
</script>

<script lang="ts">
  import type { ConversationEventReply, DecisionPost } from "./types";
  import { DropdownContextMenu, setIsPhoneContext } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { setContext } from "svelte";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import {
    provideStoryZero,
    STORY_COMPLETE,
    STORY_ZERO_SESSION,
  } from "$lib/components/zero/storyZero";
  import { providePostDecisionState } from "./postDecisionState.svelte";
  import { providePostExecuteState } from "./postExecuteState.svelte";
  import ReplyDropdownContents from "./ReplyDropdownContents.svelte";

  interface Props {
    authored?: boolean;
    isSubReply?: boolean;
    menu?: "dropdown" | "contextMenu";
  }

  const { authored = true, isSubReply = false, menu = "dropdown" }: Props = $props();

  const queryClient = new QueryClient();

  setIsPhoneContext();
  setContext(AUTH_CTX_KEY, {
    memberId: STORY_ZERO_SESSION.memberId,
    orgId: STORY_ZERO_SESSION.orgId,
    userId: STORY_ZERO_SESSION.userId,
  });
  provideStoryZero(() => ({ current: undefined, details: STORY_COMPLETE }));
  providePostDecisionState(
    () =>
      ({
        id: STORY_POST_ID,
        teamId: STORY_TEAM_ID,
        currentDecision: undefined,
        latestDecisionRun: undefined,
      }) as unknown as DecisionPost,
  );
  providePostExecuteState(() => ({
    postId: STORY_POST_ID,
    teamId: STORY_TEAM_ID,
    open: () => undefined,
  }));

  const reply = $derived({
    id: STORY_REPLY_ID,
    postId: STORY_POST_ID,
    repliesToId: isSubReply ? STORY_ROOT_REPLY_ID : null,
    author: { user: { id: authored ? STORY_ZERO_SESSION.userId : STORY_OTHER_USER_ID } },
  } as unknown as ConversationEventReply);
  const authorName = $derived(authored ? "You" : "Morgan Lee");
</script>

<QueryClientProvider client={queryClient}>
  <main class="min-h-screen bg-background px-4 py-16 text-foreground sm:px-8">
    <div class="mx-auto w-full max-w-[704px] rounded-lg border bg-muted/50">
      <DropdownContextMenu.Root
        dropdownOpen={menu === "dropdown"}
        contextMenuOpen={menu === "contextMenu"}
      >
        <DropdownContextMenu.Area class="flex flex-col gap-2 px-3 py-4 sm:px-4">
          <div class="flex items-center gap-1.5">
            <span class="size-6 shrink-0 rounded-full bg-muted"></span>
            <p class="text-sm font-medium leading-none">{authorName}</p>
            <span class="text-[11px] text-muted-foreground">2h</span>
            <span class="ml-auto">
              <DropdownContextMenu.Button />
            </span>
          </div>

          <p class="text-base">
            Pricing goes live on Thursday, so the launch note should go out that morning.
          </p>
        </DropdownContextMenu.Area>

        <ReplyDropdownContents
          {reply}
          {isSubReply}
          onDelete={() => undefined}
          onEdit={() => undefined}
          onReplySelect={() => undefined}
          teamSlug="product"
        />
      </DropdownContextMenu.Root>
    </div>
  </main>
</QueryClientProvider>
