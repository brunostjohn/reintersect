<script lang="ts">
  import type { TranscriptPart } from "@reintersect/database/agentTranscript";
  import type { Snippet } from "svelte";
  import type { AuthContext } from "$lib/components/authGuard/types";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { Option } from "effect";
  import { setContext, untrack } from "svelte";
  import {
    provideConversationDisclosure,
    provideDisclosureScope,
    useDisclosure,
  } from "$lib/components/agents/disclosure";
  import { provideItemDetailScope } from "$lib/components/agents/parts/itemDetail";
  import { COMPLETE, ERRORED, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import {
    IntegrationInstalledApps,
    provideIntegrationInstalledApps,
  } from "$lib/components/editor/adapters/integrationApps.svelte";
  import { STORY_APP_ID, STORY_CONNECTOR_ID, STORY_VIEWER_ID } from "./storyFixtures";

  type StoryApprovalStatus = "Pending" | "Approved" | "Denied" | "Expired";

  interface StoryApproval {
    readonly status: StoryApprovalStatus;
    readonly memberId?: string;
    readonly expiresAt?: number;
  }

  interface Props {
    children: Snippet;
    approval?: StoryApproval | "loading";
    detail?: "loading" | "error" | TranscriptPart;
    openKey?: string;
  }

  const { children, approval, detail = "loading", openKey }: Props = $props();

  const VIEWER_ID = STORY_VIEWER_ID;
  const CONVERSATION_ID = "conversation-story";
  const MESSAGE_ID = "message-story";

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

  const INSTALLED_APPS = new IntegrationInstalledApps(() => ({
    apps: [
      {
        installId: "install-story",
        appId: STORY_APP_ID,
        slug: "deploys",
        name: "Acme Deploys",
        iconAssetId: null,
        dev: false,
        versionId: "version-story",
        manifest: Option.none(),
      },
    ],
    connectors: [{ connectorId: STORY_CONNECTOR_ID, slug: "linear", name: "Linear", app: null }],
  }));

  const CIRCLES = [{ teamId: "circle-story", team: { id: "circle-story", name: "Releases" } }];

  const queryClient = new QueryClient();

  const approvalRows = () => {
    if (approval === undefined) return { current: [], details: COMPLETE };
    if (approval === "loading") return { current: [], details: UNKNOWN };

    return {
      current: [
        {
          id: "approval-story",
          conversationId: CONVERSATION_ID,
          toolCallId: "call-story",
          itemIndex: 0,
          memberId: approval.memberId ?? VIEWER_ID,
          status: approval.status,
          expiresAt: approval.expiresAt ?? Date.now() + 14 * 60_000,
        },
      ],
      details: COMPLETE,
    };
  };

  const detailView = () => {
    if (detail === "loading") return { current: undefined, details: UNKNOWN };
    if (detail === "error") return { current: undefined, details: ERRORED };

    return {
      current: { itemId: MESSAGE_ID, conversationId: CONVERSATION_ID, part: detail },
      details: COMPLETE,
    };
  };

  setContext(AUTH_CTX_KEY, AUTH_CONTEXT);
  setStoryZero((queryName) => {
    if (queryName === "agentToolApprovals.forConversation") return approvalRows();
    if (queryName === "ai.chainItemDetail") return detailView();
    if (queryName === "circles.myCircles") return { current: CIRCLES, details: COMPLETE };

    return { current: [], details: COMPLETE };
  });
  provideIntegrationInstalledApps(INSTALLED_APPS);
  provideConversationDisclosure(() => CONVERSATION_ID);
  provideDisclosureScope(() => "story-chain");
  provideItemDetailScope(() => ({
    conversationId: CONVERSATION_ID,
    messageId: MESSAGE_ID,
    livePart: () => undefined,
  }));

  const disclosure = useDisclosure(() => openKey);

  untrack(() => {
    if (openKey !== undefined) disclosure.set(true);
  });
</script>

<QueryClientProvider client={queryClient}>
  <div class="bg-background mx-auto max-w-xl p-4">{@render children()}</div>
</QueryClientProvider>
