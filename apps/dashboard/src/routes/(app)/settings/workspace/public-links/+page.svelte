<script lang="ts">
  import type { Snapshot } from "@sveltejs/kit";
  import type { PublicLinksTab } from "$lib/components/ui/settings/parts/publicLinks";
  import { m } from "@reintersect/copy/messages";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import { usePublicLinksFlag } from "$lib/components/publicLinks/usePublicLinksFlag.svelte";
  import AdminOnlyWorkspaceSettings from "$lib/components/ui/settings/AdminOnlyWorkspaceSettings.svelte";
  import { WorkspacePublicLinks } from "$lib/components/ui/settings/parts/publicLinks";
  import { dev } from "$lib/constants";
  import { usePosthogIdentified, useTitle } from "$lib/hooks";

  useTitle((titleStore) => {
    titleStore.title = m.public_links_admin_page_title();
  });

  const publicLinksFlag = usePublicLinksFlag();
  const identified = usePosthogIdentified();

  let tab = $state<PublicLinksTab>("links");

  export const snapshot: Snapshot<PublicLinksTab> = {
    capture: () => tab,
    restore: (value) => {
      tab = value;
    },
  };

  const flagState = $derived.by(() => {
    if (!(dev || (identified.current && publicLinksFlag.flagResolved))) return "loading";

    return publicLinksFlag.flagValue ? "enabled" : "disabled";
  });

  $effect(() => {
    if (flagState !== "disabled") return;

    void goto(resolve("/settings"), { replaceState: true, state: { ...page.state } });
  });
</script>

{#if flagState === "enabled"}
  <AdminOnlyWorkspaceSettings> <WorkspacePublicLinks bind:tab /> </AdminOnlyWorkspaceSettings>
{/if}
