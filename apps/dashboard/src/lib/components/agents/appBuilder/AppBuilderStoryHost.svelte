<script lang="ts">
  import type { Snippet } from "svelte";
  import type { AuthContext } from "$lib/components/authGuard/types";
  import type { PublishRequestView } from "./types";
  import { settledQuery } from "@reintersect/tiptap-svelte";
  import { setIntegrationAppAdapter } from "@reintersect/tiptap-svelte/integrationBlocks";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { setContext, untrack } from "svelte";
  import { COMPLETE, ERRORED, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import { provideZeroIntegrationBlockData } from "$lib/components/editor/adapters/integrationBlockData.svelte";
  import { IntegrationBlockPreviews } from "$lib/components/editor/adapters/integrationBlockPreviews.svelte";
  import { publishRequestQueryKey } from "./publishRequests";
  import {
    STORY_APP_ID,
    STORY_CONVERSATION_ID,
    STORY_REQUEST_ID,
    STORY_TRY_BLOCK_ID,
    STORY_TRY_TREE,
  } from "./storyFixtures";

  type StoryApproval = "Pending" | "Approved" | "Denied" | "Expired" | "loading" | "error";

  type StoryBlock = "live" | "loading" | "removed" | "error";

  interface Props {
    children: Snippet;
    request?: PublishRequestView;
    approval?: StoryApproval;
    block?: StoryBlock;
  }

  const { children, request, approval, block = "live" }: Props = $props();

  const VIEWER_ID = "member-story";

  const AUTH_CONTEXT: AuthContext = {
    memberId: VIEWER_ID,
    orgId: "organization-story",
    userId: "user-story",
    featurebaseHash: undefined,
    featurebaseToken: undefined,
    intercomHash: undefined,
    intercomToken: undefined,
    meilisearchToken: undefined,
    usesPublicEmailDomain: false,
    activeSubscription: undefined,
    subscriptions: [],
  };

  const VIEWER = { id: VIEWER_ID, role: "member", user: { name: "Maya Chen" } };

  const OWN_APPS = [{ id: STORY_APP_ID, name: "Standup Poll", iconAssetId: null }];

  const TRY_ROW = {
    id: STORY_TRY_BLOCK_ID,
    appId: STORY_APP_ID,
    revision: 1,
    final: false,
    tree: STORY_TRY_TREE,
    summary: STORY_TRY_TREE.attrs.summary,
    reopenable: false,
    createdByMemberId: VIEWER_ID,
    teamId: "circle-story",
    audienceSlots: [],
    staleAfter: null,
    install: { kind: "Workspace", memberId: null },
  };

  const NEVER = () => new Promise<never>(() => undefined);

  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, staleTime: Number.POSITIVE_INFINITY, refetchOnMount: false },
    },
  });

  const approvalView = () =>
    untrack(() => {
      if (approval === undefined) return { current: [], details: COMPLETE };
      if (approval === "loading") return { current: undefined, details: UNKNOWN };
      if (approval === "error") return { current: undefined, details: ERRORED };

      return {
        current: [
          {
            id: "approval-try-standup",
            conversationId: STORY_CONVERSATION_ID,
            toolCallId: "call-app-builder",
            memberId: VIEWER_ID,
            status: approval,
            expiresAt: Date.now() + 14 * 60_000,
          },
        ],
        details: COMPLETE,
      };
    });

  const blockView = () =>
    untrack(() => {
      if (block === "loading") return { current: undefined, details: UNKNOWN };
      if (block === "removed") return { current: undefined, details: COMPLETE };
      if (block === "error") return { current: undefined, details: ERRORED };

      return { current: TRY_ROW, details: COMPLETE };
    });

  untrack(() => {
    if (request === undefined) return;

    const queryKey = publishRequestQueryKey(AUTH_CONTEXT.orgId, STORY_REQUEST_ID);

    if (request._tag === "loading") {
      void queryClient.prefetchQuery({ queryKey, queryFn: NEVER });
      return;
    }

    queryClient.setQueryData(queryKey, request);
  });

  setContext(AUTH_CTX_KEY, AUTH_CONTEXT);
  setStoryZero((queryName) => {
    if (queryName === "apps.mine") return { current: OWN_APPS, details: COMPLETE };
    if (queryName === "agentToolApprovals.forConversation") return approvalView();
    if (queryName === "integrationBlocks.byId") return blockView();
    if (queryName === "people.meMember") return { current: VIEWER, details: COMPLETE };

    return { current: [], details: COMPLETE };
  });
  provideZeroIntegrationBlockData(new IntegrationBlockPreviews());
  setIntegrationAppAdapter({ useApp: () => settledQuery({ name: "Standup Poll" }) });
</script>

<QueryClientProvider client={queryClient}>
  <div class="bg-background mx-auto max-w-xl p-4">{@render children()}</div>
</QueryClientProvider>
