<script lang="ts">
  import type { Z } from "@reintersect/zero-svelte";
  import type { WorkspaceMemberDetails } from "./types";
  import { Tooltip } from "@reintersect/ui";
  import { ZERO_CONTEXT_KEY } from "@reintersect/zero-svelte";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { onDestroy, setContext, untrack } from "svelte";
  import DeleteMemberDialog from "./deleteMemberDialog.svelte";
  import MemberDrawer from "./MemberDrawer.svelte";
  import RoleSelect from "./roleSelect.svelte";

  interface Props {
    member: WorkspaceMemberDetails;
    zero: Pick<Z, "mutateRaw">;
    mode?: "role" | "remove" | "drawer";
    onSuccess?: () => void;
    describedBy?: string;
  }

  const { member, zero, mode = "role", onSuccess, describedBy }: Props = $props();

  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  setContext(
    ZERO_CONTEXT_KEY,
    untrack(() => zero),
  );
  setContext(Symbol.for("zero-mutation-reporter"), () => undefined);
  onDestroy(() => client.clear());
</script>

<QueryClientProvider {client}>
  <Tooltip.Provider>
    {#if mode === "remove"}
      <DeleteMemberDialog {member} open {onSuccess} />
    {:else if mode === "drawer"}
      <MemberDrawer {member} open />
    {:else}
      <RoleSelect value={member.role} id={member.id} aria-describedby={describedBy} />
    {/if}
  </Tooltip.Provider>
</QueryClientProvider>
