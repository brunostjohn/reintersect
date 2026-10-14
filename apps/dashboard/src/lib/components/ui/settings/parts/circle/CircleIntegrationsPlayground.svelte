<script lang="ts">
  import type { IntegrationProviderValue } from "@reintersect/backend/schema";
  import type { WorkspaceGranolaFolder, WorkspaceLinearTeam } from "@reintersect/effect/schema";
  import type { Snippet } from "svelte";
  import type { WorkspaceGithubRepository } from "./connectorRows";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { setContext } from "svelte";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import { ZERO_CONTEXT_KEY } from "$lib/components/zero";

  const MUTATION_REPORTER_KEY = Symbol.for("zero-mutation-reporter");
  const STORY_SESSION = {
    memberId: "member-story",
    orgId: "organization-story",
    userId: "user-story",
  };
  const STORY_CIRCLE = {
    id: "team-story",
    emoji: "🎛️",
    name: "Design systems",
    slug: "design-systems",
    teamMembers: [],
  };
  const CONNECTED_AT = Date.UTC(2026, 5, 2, 9, 0, 0);

  const ACTIVE_SUBSCRIPTION = { id: "subscription-story", status: "active" };

  const COMPLETE = { type: "complete" as const };
  const UNKNOWN = { type: "unknown" as const };
  const ERRORED = {
    type: "error" as const,
    error: { message: "The sync connection dropped", name: "QueryError" },
  };
  const SETTLED = Promise.resolve({ type: "success" as const });

  interface StoryIntegration {
    readonly provider: IntegrationProviderValue;
    readonly status?: "Active" | "Suspended" | "Revoked";
    readonly refreshFailedAt?: number | null;
  }

  interface StoryLink {
    readonly provider: IntegrationProviderValue;
    readonly externalId: string;
    readonly externalName?: string | null;
  }

  interface Props {
    children: Snippet;
    integrations?: "loading" | readonly StoryIntegration[];
    circleLinks?: "loading" | "error" | readonly StoryLink[];
    workspaceLinks?: readonly StoryLink[];
    teams?: readonly WorkspaceLinearTeam[];
    repositories?: readonly WorkspaceGithubRepository[];
    folders?: readonly WorkspaceGranolaFolder[];
    admin?: boolean;
    paid?: boolean;
    bannerImage?: string | null;
    connectedTo?: string;
  }

  const {
    children,
    integrations = [],
    circleLinks = [],
    workspaceLinks = [],
    teams = [],
    repositories = [],
    folders = [],
    admin = true,
    paid = false,
    bannerImage = null,
    connectedTo,
  }: Props = $props();

  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

  const seedConnectorLists = () => {
    queryClient.setQueryData(["integrations", "linear", "teams", STORY_SESSION.orgId], { teams });
    queryClient.setQueryData(["integrations", "github", "repositories", STORY_SESSION.orgId], {
      repositories,
    });
    queryClient.setQueryData(["integrations", "granola", "folders", STORY_SESSION.orgId], {
      folders,
      cached: false,
    });
  };

  seedConnectorLists();

  const toIntegrationRow = ({ provider, status, refreshFailedAt }: StoryIntegration) => ({
    id: `integration-${provider}`,
    organizationId: STORY_SESSION.orgId,
    provider,
    status: status ?? "Active",
    refreshFailedAt: refreshFailedAt ?? null,
    accountLabel: "reintersect",
    createdAt: CONNECTED_AT,
    updatedAt: CONNECTED_AT,
    metadata: null,
    installedByMemberId: null,
    installedByMember: null,
  });

  const toLinkRow = ({ provider, externalId, externalName }: StoryLink) => ({
    id: `link-${provider}-${externalId}`,
    organizationId: STORY_SESSION.orgId,
    provider,
    externalId,
    externalName: externalName ?? null,
    teamId: STORY_CIRCLE.id,
    commentBack: true,
    historyDays: 90,
    createdAt: CONNECTED_AT,
  });

  const integrationsView = () =>
    integrations === "loading"
      ? { current: [], details: UNKNOWN }
      : { current: integrations.map(toIntegrationRow), details: COMPLETE };

  const circleLinksView = () => {
    if (circleLinks === "loading") return { current: [], details: UNKNOWN };
    if (circleLinks === "error") return { current: [], details: ERRORED };

    return { current: circleLinks.map(toLinkRow), details: COMPLETE };
  };

  const connectionPeer = (displayName: string) => {
    const host = {
      id: "peer-story-host",
      connectionId: "connection-story",
      teamId: STORY_CIRCLE.id,
      kind: "reintersect",
      role: "host",
      status: "active",
      statusReason: null,
      displayName: "Reintersect",
      avatarUrl: null,
      organizationId: STORY_SESSION.orgId,
      disconnectedAt: null,
      updatedAt: CONNECTED_AT,
    };
    const peer = {
      ...host,
      id: "peer-story-other",
      kind: "slack",
      role: "peer",
      teamId: null,
      displayName,
      organizationId: null,
    };

    return { ...host, connection: { peers: [host, peer] } };
  };

  const connectionView = () => ({
    current: connectedTo === undefined ? undefined : connectionPeer(connectedTo),
    details: COMPLETE,
  });

  const viewFor = (queryName: string | undefined) => {
    switch (queryName) {
      case "circles.findBySlug":
      case "circles.thisCircle":
        return { current: { ...STORY_CIRCLE, image: bannerImage }, details: COMPLETE };
      case "connect.forCircle":
        return connectionView();
      case "circles.members":
        return {
          current: [
            {
              id: "team-member-story",
              teamId: STORY_CIRCLE.id,
              memberId: STORY_SESSION.memberId,
              role: admin ? "owner" : "member",
            },
            {
              id: "team-member-jordan",
              teamId: STORY_CIRCLE.id,
              memberId: "member-jordan",
              role: "member",
            },
          ],
          details: COMPLETE,
        };
      case "people.meMember":
        return {
          current: { id: STORY_SESSION.memberId, role: admin ? "owner" : "member" },
          details: COMPLETE,
        };
      case "circles.meMember":
        return {
          current: {
            id: "team-member-story",
            teamId: STORY_CIRCLE.id,
            role: admin ? "owner" : "member",
            notificationMode: "relevant",
            notificationsMutedAt: null,
            notificationsMutedUntil: null,
          },
          details: COMPLETE,
        };
      case "integrations.workspaceIntegrations":
        return integrationsView();
      case "integrations.circleLinks":
        return circleLinksView();
      case "integrations.workspaceLinks":
        return { current: workspaceLinks.map(toLinkRow), details: COMPLETE };
      case "orgs.subscriptions":
        return { current: paid ? ACTIVE_SUBSCRIPTION : undefined, details: COMPLETE };
      default:
        return { current: [], details: COMPLETE };
    }
  };

  // biome-ignore lint/complexity/useMaxParams: needs to match the internals
  const materialize = (
    _query: unknown,
    _refetch: () => void,
    _options: unknown,
    _args: unknown,
    queryName: string | undefined,
  ) => ({
    ...viewFor(queryName),
    destroy: () => undefined,
    updateTTL: () => undefined,
  });

  setContext(AUTH_CTX_KEY, STORY_SESSION);
  setContext(MUTATION_REPORTER_KEY, () => undefined);
  setContext(ZERO_CONTEXT_KEY, {
    clientID: "storybook",
    context: STORY_SESSION,
    current: { preload: () => ({ cleanup: () => undefined, complete: Promise.resolve() }) },
    destroyView: () => undefined,
    materialize,
    mutateRaw: () => ({ client: SETTLED, server: SETTLED }),
  });
</script>

<main class="min-h-screen bg-background text-foreground">
  <QueryClientProvider client={queryClient}>{@render children()}</QueryClientProvider>
</main>
