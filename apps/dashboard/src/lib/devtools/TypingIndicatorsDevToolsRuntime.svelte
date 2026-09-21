<script lang="ts">
  import { profileName } from "@reintersect/effect/clientUtils";
  import { queries } from "@reintersect/zero";
  import { watch } from "runed";
  import { onDestroy } from "svelte";
  import { useZero, useZeroQuery } from "$lib/components/zero";
  import { typingIndicatorDevTools } from "$lib/devtools/typingIndicatorDevTools.svelte";

  const z = useZero();
  const workspaceMembers = useZeroQuery(() => queries.orgs.orgMembers({ limit: 6 }));
  const availableMembers = $derived(
    (workspaceMembers.current ?? [])
      .filter(({ id }) => id !== z.context?.memberId)
      .slice(0, 5)
      .map(({ id, user }) => ({ id, name: profileName(user, "Workspace member") })),
  );
  const memberLoadState = $derived.by(() => {
    if (workspaceMembers.stale || workspaceMembers.loading) return "loading";
    if (workspaceMembers.error) return "error";
    return "ready";
  });

  watch.pre(
    [
      () => z.context?.orgId,
      () => availableMembers,
      () => workspaceMembers.complete,
      () => workspaceMembers.stale,
      () => memberLoadState,
    ],
    ([workspaceKey, members, complete, stale, loadState]) => {
      typingIndicatorDevTools.setWorkspace(workspaceKey ?? null);
      if (!workspaceKey) return;

      typingIndicatorDevTools.memberLoadState = loadState;
      if (!stale && (members.length > 0 || complete)) {
        typingIndicatorDevTools.setWorkspaceMembers(workspaceKey, members);
      }
    },
  );

  onDestroy(() => typingIndicatorDevTools.dispose());
</script>
