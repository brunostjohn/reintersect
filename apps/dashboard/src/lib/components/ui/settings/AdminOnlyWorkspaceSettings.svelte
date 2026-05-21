<script lang="ts">
  import type { Snippet } from "svelte";
  import { watch } from "runed";
  import { onMount } from "svelte";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { useOrgPermissions } from "$lib/hooks";

  interface Props {
    children: Snippet;
  }

  const { children }: Props = $props();
  const orgPermissions = useOrgPermissions();
  const isAdminOrOwner = $derived(orgPermissions.hasRole(["admin", "owner"]));

  const redirectIfUnauthorized = () => {
    if (!orgPermissions.query.complete || isAdminOrOwner) return;

    void goto(resolve("/settings/workspace/profile"));
  };

  watch([() => orgPermissions.query.complete, () => orgPermissions.role], redirectIfUnauthorized);
  onMount(redirectIfUnauthorized);
</script>

{#if isAdminOrOwner}
  {@render children()}
{/if}
