<script lang="ts">
  import type { Snippet } from "svelte";
  import type { CallRouteController } from "$lib/components/calls/callRoute.svelte";
  import { onMount } from "svelte";
  import { beforeNavigate, goto } from "$app/navigation";
  import LeaveCallDialog from "$lib/components/calls/stage/LeaveCallDialog.svelte";

  interface Props {
    controller: CallRouteController;
    children: Snippet;
  }

  const { controller, children }: Props = $props();

  let leaveDialogOpen = $state(false);
  let pendingTarget = $state.raw<URL | null>(null);

  beforeNavigate((navigation) => {
    if (navigation.willUnload || !controller.session.live) return;

    navigation.cancel();
    pendingTarget = navigation.to?.url ?? null;
    leaveDialogOpen = true;
  });

  const confirmLeave = async () => {
    const target = pendingTarget;

    pendingTarget = null;
    await controller.leave("navigation");

    if (target !== null) await goto(target);
  };

  const guardUnload = (event: BeforeUnloadEvent) => {
    if (controller.session.live) event.preventDefault();
  };

  onMount(() => () => controller.destroy());
</script>

<svelte:window onbeforeunload={guardUnload} onpagehide={() => void controller.leave("unload")} />

{@render children()}

<LeaveCallDialog
  bind:open={leaveDialogOpen}
  onLeave={() => void confirmLeave()}
  onStay={() => (pendingTarget = null)}
/>
