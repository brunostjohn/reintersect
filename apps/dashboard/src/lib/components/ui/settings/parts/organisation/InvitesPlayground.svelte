<script lang="ts">
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { onDestroy } from "svelte";
  import { COMPLETE, ERRORED, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import { installFakeBackend } from "$lib/story/fakeBackend";
  import { Pace } from "$lib/story/fakeBackend/pace.svelte";
  import Invites from "./Invites.svelte";

  interface Props {
    state: "loading" | "error" | "empty" | "populated";
  }

  const { state }: Props = $props();

  const queryClient = new QueryClient();
  const pace = new Pace("realistic");
  const uninstall = installFakeBackend({
    pace,
    rpc: {},
    http: [],
    uploads: { pace, origin: "https://storybook.invalid/uploads", complete: () => undefined },
    openTab: () => undefined,
  });

  const invitations = [
    {
      id: "invite-one",
      email: "alexandria.montgomery@example.com",
      role: "member",
      expiresAt: Date.now() + 172_800_000,
    },
    { id: "invite-two", email: "sam@example.com", role: "admin", expiresAt: Date.now() - 1000 },
  ];

  setStoryZero((name) => {
    if (name !== "orgs.pendingInvitations") return { current: undefined, details: COMPLETE };
    if (state === "loading") return { current: undefined, details: UNKNOWN };
    if (state === "error") return { current: undefined, details: ERRORED };
    return { current: state === "empty" ? [] : invitations, details: COMPLETE };
  });

  onDestroy(() => {
    uninstall();
    pace.clear();
    queryClient.clear();
  });
</script>

<QueryClientProvider client={queryClient}><Invites /></QueryClientProvider>
