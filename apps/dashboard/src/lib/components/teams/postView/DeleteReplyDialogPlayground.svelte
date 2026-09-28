<script module lang="ts">
  const STORY_SESSION = { memberId: "member-story", orgId: "org-story", userId: "user-story" };
  const STORY_OTHER_MEMBER_ID = "member-author";
  const STORY_AGENT_ACTOR_ID = "reintersect";
</script>

<script lang="ts">
  import type { ZeroMutationErrorReporter } from "@reintersect/zero-svelte";
  import type { ConversationEventReply } from "./types";
  import { setIsPhoneContext } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { setContext } from "svelte";
  import { setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import DeleteReplyDialog from "./DeleteReplyDialog.svelte";

  interface Props {
    variant: "agentRun" | "agentDecision" | "agent" | "own" | "other";
  }

  const { variant }: Props = $props();

  const queryClient = new QueryClient();
  let open = $state(true);

  setIsPhoneContext();
  setContext(AUTH_CTX_KEY, STORY_SESSION);
  setContext<ZeroMutationErrorReporter>(Symbol.for("zero-mutation-reporter"), () => undefined);
  setStoryZero(() => ({ current: undefined, details: UNKNOWN }));

  const paragraph = {
    type: "paragraph",
    content: [{ type: "text", text: "Pricing goes live on Thursday." }],
  };
  const agentBlock = $derived.by(() => {
    if (variant === "agentRun") {
      return [{ type: "agentBlock", attrs: { kind: "run", id: "run-1" } }];
    }
    if (variant === "agentDecision") {
      return [{ type: "agentBlock", attrs: { kind: "decision", id: "decision-run-1" } }];
    }
    return [];
  });
  const memberAuthorId = $derived(
    variant === "own" ? STORY_SESSION.memberId : STORY_OTHER_MEMBER_ID,
  );
  const reply = $derived.by(() => {
    if (variant === "own" || variant === "other") {
      return {
        id: "reply-story",
        authorId: memberAuthorId,
        author: {
          id: memberAuthorId,
          kind: "member",
          member: {
            id: memberAuthorId,
            user: { id: `user-${memberAuthorId}`, name: "Ana Lima" },
          },
        },
        triggeredByMemberId: null,
        content: { type: "doc", content: [paragraph] },
      } as unknown as ConversationEventReply;
    }

    return {
      id: "reply-story",
      authorId: STORY_AGENT_ACTOR_ID,
      author: { id: STORY_AGENT_ACTOR_ID, kind: "agent", member: null, appStream: null },
      triggeredByMemberId: STORY_SESSION.memberId,
      content: { type: "doc", content: [paragraph, ...agentBlock] },
    } as unknown as ConversationEventReply;
  });
</script>

<QueryClientProvider client={queryClient}>
  <div class="min-h-72 bg-background p-6 text-foreground">
    <DeleteReplyDialog bind:open {reply} onDeleted={() => undefined} />
  </div>
</QueryClientProvider>
