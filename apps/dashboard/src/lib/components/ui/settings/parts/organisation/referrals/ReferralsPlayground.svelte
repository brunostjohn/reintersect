<script lang="ts">
  import type { Snippet } from "svelte";
  import type { ReferralCodeRow } from "./types";
  import { WorkspaceRPC } from "@reintersect/backend/client";
  import { Toaster } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { Effect } from "effect";
  import { onDestroy } from "svelte";
  import { COMPLETE, ERRORED, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import { installFakeBackend } from "$lib/story/fakeBackend";
  import { Pace } from "$lib/story/fakeBackend/pace.svelte";
  import { rpcRoute } from "$lib/story/fakeBackend/rpcFraming";

  type StoryReferralState = "loading" | "error" | "empty" | ReferralCodeRow;

  type StoryEnsureOutcome = "succeeds" | "fails" | "hangs";

  interface Props {
    children: Snippet;
    referral: StoryReferralState;
    ensure?: StoryEnsureOutcome;
  }

  const { children, referral, ensure = "succeeds" }: Props = $props();

  const STORY_ROW_IDS = { id: "invite-code-story", organizationId: "organization-story" };

  const viewOf = (state: StoryReferralState) => {
    if (state === "loading") return { current: undefined, details: UNKNOWN };
    if (state === "error") return { current: undefined, details: ERRORED };
    if (state === "empty") return { current: undefined, details: COMPLETE };

    return { current: { ...STORY_ROW_IDS, ...state }, details: COMPLETE };
  };

  const ensureOutcome = (outcome: StoryEnsureOutcome) => {
    if (outcome === "hangs") return Effect.never;
    if (outcome === "fails") return Effect.dieMessage("The story backend refused the code.");

    return Effect.void;
  };

  const pace = new Pace("realistic");
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });

  setStoryZero(() => viewOf(referral));

  const uninstall = installFakeBackend({
    pace,
    rpc: {
      "/rpc/workspace": rpcRoute(WorkspaceRPC)({
        WorkspaceEnsureReferralCode: () => ensureOutcome(ensure),
      }),
    },
    http: [],
    uploads: { pace, origin: "https://storybook.invalid/uploads", complete: () => undefined },
    openTab: () => undefined,
  });

  onDestroy(() => {
    uninstall();
    pace.clear();
    queryClient.clear();
  });
</script>

<QueryClientProvider client={queryClient}>
  <main class="min-h-screen bg-background text-foreground">{@render children()}</main>
</QueryClientProvider>
<Toaster />
