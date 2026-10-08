<script lang="ts">
  import type { WorkspaceMemberDetails } from "./types";
  import { Tooltip } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { onDestroy, setContext } from "svelte";
  import { COMPLETE, setStoryZero } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import DataTable from "./dataTable.svelte";

  interface Props {
    members: WorkspaceMemberDetails[];
    mutate: () => Promise<void>;
  }

  const { members, mutate }: Props = $props();

  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  setContext(AUTH_CTX_KEY, {
    memberId: "member-self",
    orgId: "organization-story",
    userId: "user-story",
  });
  setContext(Symbol.for("zero-mutation-reporter"), () => undefined);
  setStoryZero(
    (name) => ({ current: name === "orgs.orgMembers" ? members : undefined, details: COMPLETE }),
    () => mutate(),
  );
  onDestroy(() => client.clear());
</script>

<QueryClientProvider {client}>
  <Tooltip.Provider><DataTable /></Tooltip.Provider>
</QueryClientProvider>
