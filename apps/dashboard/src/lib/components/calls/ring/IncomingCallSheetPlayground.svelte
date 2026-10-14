<script lang="ts">
  import type { DmCallPartner } from "$lib/components/calls/dm/types";
  import type { IncomingCallLayout, IncomingCallPhase } from "./types";
  import { Button } from "@reintersect/ui";
  import IncomingCallSheet from "./IncomingCallSheet.svelte";

  interface Props {
    phase?: IncomingCallPhase;
    layout?: IncomingCallLayout;
    longName?: boolean;
  }

  const { phase = "ringing", layout = "desktop", longName = false }: Props = $props();

  const caller = $derived<DmCallPartner>({
    memberId: "member-grace",
    name: longName ? "Grace Hopper-Ramírez de la Fuente" : "Grace Hopper",
    user: {
      firstName: "Grace",
      lastName: "Hopper",
      image: null,
      imageTransformedAt: null,
    },
  });

  let shown = $derived<IncomingCallPhase | "closed">(phase);
  let lastAction = $state("");

  const act = (action: string, next: IncomingCallPhase | "closed") => {
    lastAction = action;
    shown = next;
  };
</script>

<div class="relative min-h-[420px] w-full overflow-hidden bg-background">
  <div
    class={layout === "phone"
      ? "absolute inset-x-3 top-3"
      : "absolute left-1/2 top-3 w-[min(calc(100%-2rem),25rem)] -translate-x-1/2"}
  >
    {#if shown !== "closed"}
      <IncomingCallSheet
        {caller}
        phase={shown}
        {layout}
        onJoin={() => act("join", "joining")}
        onDecline={() => act("decline", "closed")}
        onCallBack={() => act("call back", "closed")}
        onDismiss={() => act("dismiss", "closed")}
      />
    {/if}
  </div>

  <div
    class="absolute inset-x-0 bottom-4 flex flex-col items-center gap-2 text-xs text-muted-foreground"
  >
    {#if lastAction}
      <p data-story-last-action={lastAction}>Last action: {lastAction}</p>
    {/if}
    {#if shown === "closed"}
      <Button variant="outline" size="sm" onclick={() => act("", phase)}>Ring again</Button>
    {/if}
  </div>
</div>
