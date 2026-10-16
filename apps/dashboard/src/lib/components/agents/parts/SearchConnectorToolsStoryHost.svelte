<script lang="ts">
  import type { Connection } from "@reintersect/backend/schema";
  import type { AuthContext } from "$lib/components/authGuard/types";
  import type { PartByType } from "./types";
  import { setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { setContext, untrack } from "svelte";
  import {
    provideConversationDisclosure,
    provideDisclosureScope,
  } from "$lib/components/agents/disclosure";
  import { disclosureStore } from "$lib/components/agents/disclosure/disclosureStore.svelte";
  import { COMPLETE, setStoryZero } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import { connectionsQueryKey, toolkitQueryKey } from "$lib/components/connections";
  import {
    IntegrationInstalledApps,
    provideIntegrationInstalledApps,
  } from "$lib/components/editor/adapters/integrationApps.svelte";
  import { STORY_EXECUTE_CONNECTORS } from "./connectorItemFixtures";
  import SearchConnectorToolsPart from "./SearchConnectorToolsPart.svelte";

  type SearchPart = PartByType<"tool-SearchConnectorTools">;

  type StoryRole = "member" | "admin";

  interface Props {
    part: { readonly toolCallId: string };
    connections?: ReadonlyArray<Pick<Connection, "toolkitSlug" | "status">>;
    connectedConnectorIds?: ReadonlyArray<string>;
    viewerRole?: StoryRole;
    opened?: boolean;
    shimmer?: boolean;
  }

  const {
    part,
    connections = [],
    connectedConnectorIds = [],
    viewerRole = "member",
    opened = false,
    shimmer = false,
  }: Props = $props();

  const VIEWER_ID = "member-story";
  const DISCLOSURE_SCOPE = "tool-search";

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

  const TOOLKIT_NAMES = [
    { slug: "gmail", name: "Gmail" },
    { slug: "linear", name: "Linear" },
    { slug: "slack", name: "Slack" },
    { slug: "googlecalendar", name: "Google Calendar" },
    { slug: "hubspot", name: "HubSpot" },
  ];

  const conversationId = $props.id();
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Number.POSITIVE_INFINITY } },
  });

  const connectionList = untrack(() =>
    connections.map(({ toolkitSlug, status }, index) => ({
      id: `connection-${index}`,
      toolkitSlug,
      toolkitName: toolkitSlug,
      status,
      statusReason: null,
      isDisabled: false,
      createdAt: "2026-10-01T09:00:00.000Z",
      scope: "member" as const,
    })),
  );

  const connectionRows = () =>
    untrack(() =>
      connectedConnectorIds.map((connectorId) => ({
        id: `mcp-connection-${connectorId}`,
        connectorId,
        refreshFailedAt: null,
      })),
    );

  for (const toolkit of TOOLKIT_NAMES) {
    queryClient.setQueryData(toolkitQueryKey(toolkit.slug), toolkit);
  }
  queryClient.setQueryData(connectionsQueryKey(VIEWER_ID), connectionList);

  setIsPhoneContext();
  setContext(AUTH_CTX_KEY, AUTH_CONTEXT);
  setStoryZero((queryName) => {
    if (queryName === "mcpConnections.mine")
      return { current: connectionRows(), details: COMPLETE };
    if (queryName === "people.meMember") {
      return { current: { id: VIEWER_ID, role: untrack(() => viewerRole) }, details: COMPLETE };
    }

    return { current: [], details: COMPLETE };
  });
  provideIntegrationInstalledApps(
    new IntegrationInstalledApps(() => ({ apps: [], connectors: STORY_EXECUTE_CONNECTORS })),
  );
  provideConversationDisclosure(() => conversationId);
  provideDisclosureScope(() => DISCLOSURE_SCOPE);

  untrack(() => {
    if (!opened) return;

    disclosureStore.conversation(conversationId).set(`${DISCLOSURE_SCOPE}/${part.toolCallId}`, {
      open: true,
      whileActive: false,
    });
  });
</script>

<QueryClientProvider client={queryClient}>
  <Tooltip.Provider>
    <SearchConnectorToolsPart
      part={part as unknown as SearchPart}
      isLast
      {shimmer}
      disclosureKey={part.toolCallId}
    />
  </Tooltip.Provider>
</QueryClientProvider>
