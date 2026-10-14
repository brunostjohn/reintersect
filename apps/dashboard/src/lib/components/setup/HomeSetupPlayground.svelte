<script module lang="ts">
  export type HomeSetupScenario = "loading" | "incomplete" | "saidHi" | "complete" | "dismissed";
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import type { ArchiveCircle } from "$lib/components/chatImport/home/types";
  import type { ChatImportRow } from "$lib/components/chatImport/types";
  import { ZERO_CONTEXT_KEY } from "@reintersect/zero-svelte";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { setContext, untrack } from "svelte";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import { connectionsQueryKey } from "$lib/components/connections";
  import { passportEligibilityQueryKey } from "$lib/components/passport/data/usePassportEligibility.svelte";
  import {
    STORY_COMPLETE,
    STORY_UNKNOWN,
    STORY_ZERO_SESSION,
  } from "$lib/components/zero/storyZero";
  import SetupChecklistProvider from "./SetupChecklistProvider.svelte";

  const MUTATION_REPORTER_KEY = Symbol.for("zero-mutation-reporter");
  const SETTLED = { type: "success" as const };
  const DISMISSED_AT = Date.parse("2026-09-20T10:00:00.000Z");
  const STORY_ORG = {
    id: "organization-story",
    name: "Reintersect",
    emailDomain: "reintersect.com",
  };
  const STORY_CIRCLES = [
    {
      team: {
        id: "team-story",
        emoji: "💬",
        name: "General",
        slug: "general",
        visibility: "public",
      },
    },
  ];
  const STORY_PEOPLE = [{ id: "member-teammate" }];
  const STORY_PROVIDERS = [{ provider: "anthropic", refreshFailedAt: null }];
  const STORY_INTEGRATIONS = [{ provider: "Github", status: "Active", refreshFailedAt: null }];
  const STORY_CONNECTIONS = [
    { id: "connection-story", scope: "workspace", status: "ACTIVE", toolkitSlug: "notion" },
  ];
  const STORY_GENERAL_MESSAGE = { id: "message-story" };
  const STORY_DECISIONS = [{ id: "decision-story" }];

  interface Props {
    children: Snippet;
    scenario?: HomeSetupScenario;
    chatImport?: ChatImportRow | null;
    slackCircles?: ReadonlyArray<ArchiveCircle>;
  }

  const {
    children,
    scenario = "incomplete",
    chatImport = null,
    slackCircles = [],
  }: Props = $props();

  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        staleTime: Number.POSITIVE_INFINITY,
        refetchOnMount: false,
        refetchOnWindowFocus: false,
      },
    },
  });

  const doneRows = (rows: readonly object[]) => (scenario === "complete" ? rows : []);

  const generalRowFor = (queryName: string) =>
    queryName === "replies.authoredInGeneralByMe" && scenario !== "incomplete"
      ? STORY_GENERAL_MESSAGE
      : undefined;

  const rowsFor = (queryName: string | undefined) => {
    if (queryName === "people.meMember")
      return {
        id: STORY_ZERO_SESSION.memberId,
        organizationId: STORY_ZERO_SESSION.orgId,
        role: "owner",
        setupChecklistDismissedAt: scenario === "dismissed" ? DISMISSED_AT : null,
        setupChecklistCompletedAt: scenario === "complete" ? DISMISSED_AT : null,
        setupSkippedItems: [],
      };
    if (queryName === "orgs.current") return STORY_ORG;
    if (queryName === "circles.myCircles")
      return [...STORY_CIRCLES, ...slackCircles.map((team) => ({ team }))];
    if (queryName === "chatImports.current") return chatImport;
    if (queryName === "people.myPeople") return STORY_PEOPLE;
    if (queryName === "ai.modelProviders") return STORY_PROVIDERS;
    if (queryName === "integrations.workspaceIntegrations") return doneRows(STORY_INTEGRATIONS);
    if (queryName?.endsWith(".authoredInGeneralByMe")) return generalRowFor(queryName);
    if (queryName === "decisions.resolvedByMe") return doneRows(STORY_DECISIONS);

    return [];
  };

  untrack(() => {
    queryClient.setQueryData(
      connectionsQueryKey(STORY_ZERO_SESSION.memberId),
      scenario === "complete" ? STORY_CONNECTIONS : [],
    );
    queryClient.setQueryData(passportEligibilityQueryKey(STORY_ZERO_SESSION), { eligible: false });
  });

  setContext(AUTH_CTX_KEY, {
    ...STORY_ZERO_SESSION,
    featurebaseHash: undefined,
    featurebaseToken: undefined,
    intercomHash: undefined,
    intercomToken: undefined,
    meilisearchToken: undefined,
    usesPublicEmailDomain: false,
    activeSubscription: undefined,
    subscriptions: [],
  });
  setContext(MUTATION_REPORTER_KEY, () => undefined);
  setContext(ZERO_CONTEXT_KEY, {
    clientID: "storybook",
    context: STORY_ZERO_SESSION,
    current: {},
    destroyView: () => undefined,
    mutate: () => ({ client: Promise.resolve(SETTLED), server: Promise.resolve(SETTLED) }),
    mutateRaw: () => ({ client: Promise.resolve(SETTLED), server: Promise.resolve(SETTLED) }),
    // biome-ignore lint/complexity/useMaxParams: matches Zero's materialize signature
    materialize: (
      _query: unknown,
      _refetch: unknown,
      _options: unknown,
      _args: unknown,
      queryName: string | undefined,
    ) => ({
      get current() {
        return rowsFor(queryName);
      },
      get details() {
        return scenario === "loading" ? STORY_UNKNOWN : STORY_COMPLETE;
      },
      destroy: () => undefined,
      updateTTL: () => undefined,
    }),
  });
</script>

<QueryClientProvider client={queryClient}>
  <SetupChecklistProvider>
    <div class="min-h-screen bg-background text-foreground">
      {@render children()}
    </div>
  </SetupChecklistProvider>
</QueryClientProvider>
