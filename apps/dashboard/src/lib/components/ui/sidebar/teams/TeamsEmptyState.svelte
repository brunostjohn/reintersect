<script lang="ts">
  import Shapes from "@lucide/svelte/icons/shapes";
  import { Button } from "@reintersect/ui";
  import { onMount } from "svelte";
  import { analytics } from "$lib/analytics";
  import { testIdProps } from "$lib/utils";

  interface Props {
    isAdmin: boolean;
    onClickCreateCircle: () => void;
  }

  const { isAdmin, onClickCreateCircle }: Props = $props();

  onMount(() => {
    analytics.capture("empty_state_shown", {
      is_admin: isAdmin,
      kind: "circles_sidebar",
    });
  });
</script>

{#if isAdmin}
  <div
    class="mx-2 flex flex-col items-center justify-center gap-2 rounded-md border p-4 py-8 text-muted-foreground"
    {...testIdProps("teamsEmptyState")}
  >
    <Shapes />
    <p class="text-center text-xs">No circles yet. Get started by creating one.</p>
    <Button class="h-fit w-fit px-4 py-2" variant="secondary" onclick={onClickCreateCircle}
      >Create a circle</Button
    >
  </div>
{:else}
  <div
    class="mx-2 flex flex-col items-center justify-center gap-2 rounded-md border p-4 py-8 text-muted-foreground"
    {...testIdProps("teamsEmptyState")}
  >
    <Shapes />
    <p class="text-center text-xs">No circles yet. Ask an admin to create one for you.</p>
  </div>
{/if}
