<script lang="ts">
  import type { AuthContext } from "$lib/components/authGuard/types";
  import type { CircleDraftChannel } from "./types";
  import { setIsPhoneContext } from "@reintersect/ui";
  import { QueryClient, setQueryClientContext } from "@tanstack/svelte-query";
  import { getContext, setContext, untrack } from "svelte";
  import { COMPLETE, setStoryZero } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import { provideOnboardingFlow } from "$lib/components/onboarding/useOnboardingFlow.svelte";
  import { useSlackImportActions } from "$lib/components/slackImport/slackImportActions.svelte";
  import { useSlackImport } from "$lib/components/slackImport/useSlackImport.svelte";
  import { ZERO_CONTEXT_KEY } from "$lib/components/zero";
  import CirclesPanel from "./CirclesPanel.svelte";
  import { STORY_CHANNELS, STORY_GROUPS, STORY_IMPORT_ID } from "./circlesStoryFixtures";

  type CirclesStoryState = "working" | "failed" | "empty" | "populated" | "reviewing";

  interface Props {
    state?: CirclesStoryState;
    channels?: readonly CircleDraftChannel[];
  }

  const { state = "populated", channels = STORY_CHANNELS }: Props = $props();

  const ZERO_MUTATION_REPORTER_KEY = Symbol.for("zero-mutation-reporter");

  const PROPOSAL_STATUS = {
    working: "running",
    failed: "failed",
    empty: "completed",
    populated: "completed",
    reviewing: "completed",
  } as const;

  const storyState = untrack(() => state);
  const storyChannels = untrack(() => channels);
  const settled = storyState === "populated" || storyState === "reviewing";
  const reviewing = storyState === "reviewing";

  const importRow = {
    id: STORY_IMPORT_ID,
    source: "oauth",
    status: "active",
    wizardStep: reviewing ? "people" : "circles",
    organizationId: "organization-story",
    slackTeamName: "Acme",
    slackTeamIconUrl: null,
    circlesConfirmedAt: reviewing ? Date.UTC(2026, 8, 24) : null,
    proposalStatus: PROPOSAL_STATUS[storyState],
    channelCount: storyState === "empty" ? 0 : 42,
    personCount: 17,
    failedStage: storyState === "failed" ? "proposal" : null,
    failureCode: null,
    groups: settled ? STORY_GROUPS : [],
    channels: storyState === "empty" ? [] : storyChannels,
    exportParts: [],
  };

  setContext<AuthContext>(AUTH_CTX_KEY, {
    memberId: "member-story",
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
  });
  setIsPhoneContext();
  setQueryClientContext(new QueryClient({ defaultOptions: { queries: { retry: false } } }));
  setStoryZero((queryName) => ({
    current: queryName === "slackImports.current" ? importRow : undefined,
    details: COMPLETE,
  }));
  setContext(ZERO_MUTATION_REPORTER_KEY, () => undefined);
  setContext(ZERO_CONTEXT_KEY, {
    ...getContext<object>(ZERO_CONTEXT_KEY),
    mutateRaw: () => ({
      client: Promise.resolve({ type: "success" }),
      server: Promise.resolve({ type: "success" }),
    }),
  });
  provideOnboardingFlow();

  const importState = useSlackImport();
  const actions = useSlackImportActions();
</script>

<div class="w-full max-w-[560px] bg-background text-foreground">
  <CirclesPanel
    {importState}
    {actions}
    {reviewing}
    onBack={() => undefined}
    onContinue={() => undefined}
  />
</div>
