<script lang="ts">
  import type { Snippet } from "svelte";
  import { queries } from "@reintersect/backend/zero";
  import { watch } from "runed";
  import { onMount } from "svelte";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { useZeroQuery } from "$lib/components/zero";

  interface Props {
    children: Snippet;
  }

  const { children }: Props = $props();
  const meMemberQuery = useZeroQuery(() => queries.people.meMember());

  const isAdminOrOwner = $derived(
    meMemberQuery.current?.role === "admin" || meMemberQuery.current?.role === "owner",
  );

  const redirectIfUnauthorized = () => {
    if (!meMemberQuery.complete || isAdminOrOwner) return;

    void goto(resolve("/settings/workspace/profile"));
  };

  watch([() => meMemberQuery.complete, () => meMemberQuery.current?.role], redirectIfUnauthorized);
  onMount(redirectIfUnauthorized);
</script>

{#if isAdminOrOwner}
  {@render children()}
{/if}
