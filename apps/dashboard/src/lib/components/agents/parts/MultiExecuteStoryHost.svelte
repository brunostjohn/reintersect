<script lang="ts">
  import type { TranscriptPart } from "@reintersect/database/agentTranscript";
  import type { AuthContext } from "$lib/components/authGuard/types";
  import type { IntegrationInstalledConnector } from "$lib/components/editor/adapters/types";
  import type { StoredItemOutputLoader } from "./itemDetail";
  import type { PartByType } from "./types";
  import { projectItemPreview } from "@reintersect/database/agentTranscript";
  import { setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { setContext, untrack } from "svelte";
  import {
    provideConversationDisclosure,
    provideDisclosureScope,
  } from "$lib/components/agents/disclosure";
  import { disclosureStore } from "$lib/components/agents/disclosure/disclosureStore.svelte";
  import { COMPLETE, ERRORED, setStoryZero } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import { toolMetaQueryKey } from "$lib/components/connections";
  import {
    IntegrationInstalledApps,
    provideIntegrationInstalledApps,
  } from "$lib/components/editor/adapters/integrationApps.svelte";
  import { STORY_EXECUTE_CONNECTORS, STORY_EXECUTE_TOOL_METAS } from "./connectorItemFixtures";
  import { provideItemDetailScope, provideStoredItemOutputs } from "./itemDetail";
  import MultiExecutePart from "./MultiExecutePart.svelte";
  import { reducedDetailPart, STORED_TOOL_METAS } from "./storedOutputFixtures";

  type StoryDetail = "stored" | "inline" | "error";

  type ConnectorPart = PartByType<"tool-ExecuteConnectorTools">;

  type StoryApprovalStatus = "Pending" | "Approved" | "Denied" | "Expired";

  interface StoryApproval {
    readonly id: string;
    readonly status: StoryApprovalStatus;
    readonly memberId?: string;
  }

  interface Props {
    part: { readonly toolCallId: string };
    load: StoredItemOutputLoader;
    detail?: StoryDetail;
    opened?: ReadonlyArray<string>;
    approvals?: ReadonlyArray<StoryApproval>;
    connectedConnectorIds?: ReadonlyArray<string>;
    connectors?: ReadonlyArray<IntegrationInstalledConnector>;
    shimmer?: boolean;
  }

  const {
    part,
    load,
    detail = "stored",
    opened = [],
    approvals = [],
    connectedConnectorIds = [],
    connectors = STORY_EXECUTE_CONNECTORS,
    shimmer = false,
  }: Props = $props();

  const PART_INDEX = 1;
  const MESSAGE_ID = "storedoutputmessage";
  const DISCLOSURE_SCOPE = "connector-calls";
  const VIEWER_ID = "member-story";
  const APPROVAL_TTL_MS = 14 * 60_000;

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

  const conversationId = $props.id();
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Number.POSITIVE_INFINITY } },
  });

  const fullPart = $derived(part as unknown as TranscriptPart);
  const preview = $derived(
    projectItemPreview({
      partIndex: PART_INDEX,
      stepIndex: 0,
      segmentAnchor: 0,
      hidden: false,
      part: fullPart,
    }),
  );
  const shown = $derived((detail === "inline" ? fullPart : preview) as unknown as ConnectorPart);
  const reduced = $derived(reducedDetailPart(fullPart));

  const approvalRows = () =>
    untrack(() =>
      approvals.map(({ id, status, memberId }, itemIndex) => ({
        id,
        conversationId,
        toolCallId: part.toolCallId,
        itemIndex,
        memberId: memberId ?? VIEWER_ID,
        status,
        expiresAt: Date.now() + APPROVAL_TTL_MS,
      })),
    );

  const connectionRows = () =>
    untrack(() =>
      connectedConnectorIds.map((connectorId) => ({
        id: `connection-${connectorId}`,
        connectorId,
        refreshFailedAt: null,
      })),
    );

  const detailView = () =>
    untrack(() =>
      detail === "error"
        ? { current: undefined, details: ERRORED }
        : { current: { part: reduced }, details: COMPLETE },
    );

  for (const meta of [...STORED_TOOL_METAS, ...STORY_EXECUTE_TOOL_METAS]) {
    queryClient.setQueryData(toolMetaQueryKey(meta.slug), meta);
  }

  setIsPhoneContext();
  setContext(AUTH_CTX_KEY, AUTH_CONTEXT);
  setStoryZero((queryName) => {
    if (queryName === "ai.chainItemDetail") return detailView();
    if (queryName === "agentToolApprovals.forConversation") {
      return { current: approvalRows(), details: COMPLETE };
    }
    if (queryName === "mcpConnections.mine")
      return { current: connectionRows(), details: COMPLETE };
    if (queryName === "people.meMember") {
      return { current: { id: VIEWER_ID, role: "member" }, details: COMPLETE };
    }

    return { current: [], details: COMPLETE };
  });
  provideIntegrationInstalledApps(
    new IntegrationInstalledApps(() => ({ apps: [], connectors: untrack(() => connectors) })),
  );
  provideConversationDisclosure(() => conversationId);
  provideDisclosureScope(() => DISCLOSURE_SCOPE);
  provideItemDetailScope(() => ({
    conversationId,
    messageId: MESSAGE_ID,
    livePart: () => (detail === "inline" ? fullPart : undefined),
  }));

  untrack(() => {
    const intents = disclosureStore.conversation(conversationId);

    provideStoredItemOutputs({ load, queryClient });

    for (const row of opened) {
      intents.set(`${DISCLOSURE_SCOPE}/${part.toolCallId}/${row}`, {
        open: true,
        whileActive: false,
      });
    }
  });
</script>

<QueryClientProvider client={queryClient}>
  <Tooltip.Provider>
    <MultiExecutePart
      part={shown}
      partIndex={PART_INDEX}
      isLast
      {shimmer}
      {conversationId}
      disclosureKey={part.toolCallId}
    />
  </Tooltip.Provider>
</QueryClientProvider>
