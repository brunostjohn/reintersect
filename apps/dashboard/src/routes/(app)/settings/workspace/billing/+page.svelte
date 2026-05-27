<script lang="ts">
  import { useQueryClient } from "@tanstack/svelte-query";
  import { onMount } from "svelte";
  import { page } from "$app/state";
  import AdminOnlyWorkspaceSettings from "$lib/components/ui/settings/AdminOnlyWorkspaceSettings.svelte";
  import { Billing } from "$lib/components/ui/settings/billing";

  const queryClient = useQueryClient();

  onMount(() => {
    if (page.url.searchParams.get("subscribed") !== "true") return;

    void queryClient
      .invalidateQueries({ queryKey: ["authContext"] })
      .then(() => queryClient.refetchQueries({ queryKey: ["authContext"] }));
  });
</script>

<AdminOnlyWorkspaceSettings> <Billing /> </AdminOnlyWorkspaceSettings>
