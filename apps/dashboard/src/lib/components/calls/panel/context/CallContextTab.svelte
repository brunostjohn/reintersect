<script lang="ts">
  import type {
    CallAgendaItemKind,
    CallContextTabArgs,
    CallEchoKind,
  } from "$lib/components/calls/types";
  import type { CallContextClickKind, CallContextSource } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { watch } from "runed";
  import { analytics } from "$lib/analytics";
  import { agendaClickKind, hasAgenda } from "./agendaModel";
  import ContextLastCall from "./ContextLastCall.svelte";
  import ContextNow from "./ContextNow.svelte";
  import ContextOpenRow from "./ContextOpenRow.svelte";
  import ContextSection from "./ContextSection.svelte";
  import ContextSettled from "./ContextSettled.svelte";
  import ContextStillOpen from "./ContextStillOpen.svelte";
  import { contextCounts, contextFingerprint, orderOpenCommitments } from "./callContextModel";
  import { useCallContext } from "./useCallContext.svelte";

  interface Props {
    args: CallContextTabArgs;
    callId: string;
    enabled?: boolean;
    source?: CallContextSource;
  }

  const { args, callId, enabled = true, source }: Props = $props();

  const store = useCallContext({
    callId: () => callId,
    memberIds: () => args.memberIds,
    enabled: () => enabled,
    get source() {
      return source;
    },
  });

  const context = $derived(store.status === "populated" ? store.context : undefined);
  const open = $derived(context ? orderOpenCommitments(context.open) : []);
  const settledCount = $derived(
    context ? context.settled.decisions.length + context.settled.owners.length : 0,
  );
  const quiet = $derived(
    store.status === "empty" && args.echoes.length === 0 && !hasAgenda(args.agenda),
  );

  const track = (kind: CallContextClickKind) =>
    analytics.capture("call_context_clicked", { call_id: callId, kind });

  const trackEcho = (kind: CallEchoKind) =>
    analytics.capture("call_echo_opened", { call_id: callId, kind });

  const trackAgenda = (kind: CallAgendaItemKind) => track(agendaClickKind(kind));

  const trackNudge = () => analytics.capture("call_nudge_requested", { call_id: callId });

  watch(
    () => (context ? contextFingerprint(context) : null),
    (fingerprint) => {
      if (fingerprint === null || context === undefined) return;

      analytics.capture("call_context_shown", { call_id: callId, ...contextCounts(context) });
    },
  );
</script>

<div class="flex flex-col gap-6 px-3 pb-6 pt-4">
  <ContextStillOpen agenda={args.agenda} onopen={trackAgenda} />

  <ContextNow
    echoes={args.echoes}
    onopen={trackEcho}
    onnudge={args.nudge}
    onnudgerequested={trackNudge}
    doIts={args.doIts}
    ondoit={args.doIt}
    doItBlocked={args.doItBlocked}
  />

  {#if store.status === "error"}
    <div class="flex flex-col items-start gap-3 text-[13px] text-muted-foreground" role="alert">
      {m.calls_panel_context_load_failed()}
      <Button variant="outline" size="sm" class="h-7" onclick={store.retry}>
        {m.common_actions_try_again()}
      </Button>
    </div>
  {:else if quiet}
    <div class="flex flex-col gap-1 px-3 pt-6 text-center text-[13px]">
      <p class="font-medium text-foreground">{m.calls_panel_context_empty_title()}</p>
      <p class="text-muted-foreground [text-wrap:pretty]">
        {m.calls_panel_context_empty_description()}
      </p>
    </div>
  {:else if context}
    <ContextSection title={m.calls_panel_context_section_settled()} count={settledCount}>
      <ContextSettled settled={context.settled} onopen={track} />
    </ContextSection>

    <ContextSection title={m.calls_panel_context_section_open()} count={open.length}>
      <ul class="-mx-2 flex flex-col" aria-label={m.calls_panel_context_open_label()}>
        {#each open as commitment (commitment.memoryId)}
          <li class="min-w-0">
            <ContextOpenRow {commitment} onopen={() => track("commitment")} />
          </li>
        {/each}
      </ul>
    </ContextSection>

    {#if context.lastCall}
      <ContextSection title={m.calls_panel_context_section_last_call()} count={1}>
        <ContextLastCall lastCall={context.lastCall} onopen={track} />
      </ContextSection>
    {/if}
  {/if}
</div>
