<script lang="ts">
  import Shapes from "@lucide/svelte/icons/shapes";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { untrack } from "svelte";
  import { analytics } from "$lib/analytics";
  import { useAppStartup } from "$lib/stores/appStartup.svelte";
  import { testIdProps } from "$lib/utils";

  interface Props {
    isAdmin: boolean;
    onClickCreateCircle: () => void;
  }

  const { isAdmin, onClickCreateCircle }: Props = $props();

  const startup = useAppStartup();
  let captured = $state(false);

  $effect(() => {
    if (startup?.pending || captured) return;
    captured = true;
    untrack(() =>
      analytics.capture("empty_state_shown", {
        is_admin: isAdmin,
        kind: "circles_sidebar",
      }),
    );
  });
</script>

{#if isAdmin}
  <div
    class="mx-2 flex flex-col items-center justify-center gap-2 rounded-md border p-4 py-8 text-muted-foreground"
    {...testIdProps("teamsEmptyState")}
  >
    <Shapes />
    <p class="text-center text-xs">{m.sidebar_circles_empty_admin()}</p>
    <Button class="h-fit w-fit px-4 py-2" variant="secondary" onclick={onClickCreateCircle}
      >{m.sidebar_circles_create_a_circle()}</Button
    >
  </div>
{:else}
  <div
    class="mx-2 flex flex-col items-center justify-center gap-2 rounded-md border p-4 py-8 text-muted-foreground"
    {...testIdProps("teamsEmptyState")}
  >
    <Shapes />
    <p class="text-center text-xs">{m.sidebar_circles_empty_member()}</p>
  </div>
{/if}
