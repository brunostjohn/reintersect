<script lang="ts">
  import type { CallRelatedKind } from "@reintersect/backend/schema";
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
  import ContextBackground from "./ContextBackground.svelte";
  import ContextRelated from "./ContextRelated.svelte";
  import ContextStillOpen from "./ContextStillOpen.svelte";
  import ContextThisCall from "./ContextThisCall.svelte";
  import {
    contextCounts,
    contextFingerprint,
    echoesBesideItems,
    hasBackground,
  } from "./callContextModel";
  import { openItems } from "./itemModel";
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
    topicsRevision: () => args.topicsRevision ?? null,
    get source() {
      return source;
    },
  });

  const echoes = $derived(echoesBesideItems(args.echoes, args.items ?? []));
  const context = $derived(enabled ? store.context : undefined);
  const failed = $derived(enabled && store.status === "error");
  const relatedLoading = $derived(
    enabled && (args.topicsRevision ?? null) !== null && store.status === "loading",
  );
  const quiet = $derived(
    openItems(args.items ?? []).length === 0 &&
      echoes.length === 0 &&
      !hasAgenda(args.agenda) &&
      (!enabled || store.status === "empty"),
  );

  const track = (kind: CallContextClickKind) =>
    analytics.capture("call_context_clicked", { call_id: callId, kind });

  const trackEcho = (kind: CallEchoKind) =>
    analytics.capture("call_echo_opened", { call_id: callId, kind });

  const trackRelated = (kind: CallRelatedKind) =>
    analytics.capture("call_related_opened", { call_id: callId, kind });

  const trackAgenda = (kind: CallAgendaItemKind) => track(agendaClickKind(kind));

  const trackNudge = () => analytics.capture("call_nudge_requested", { call_id: callId });

  watch(
    () => (context && hasBackground(context) ? contextFingerprint(context) : null),
    (fingerprint) => {
      if (fingerprint === null || context === undefined) return;

      analytics.capture("call_context_shown", { call_id: callId, ...contextCounts(context) });
    },
  );
</script>

<div class="flex flex-col gap-6 px-3 pb-6 pt-4">
  <ContextThisCall
    items={args.items ?? []}
    viewerMemberId={args.viewerMemberId ?? null}
    reassignTargets={args.reassignTargets}
    doIts={args.doIts}
    doItBlocked={args.doItBlocked}
    ondismiss={args.dismissItem}
    onreassign={args.reassignItem}
    ondoit={args.doItItem}
  />

  <ContextStillOpen agenda={args.agenda} onopen={trackAgenda} />

  <ContextRelated
    topics={context?.topics ?? []}
    {echoes}
    related={context?.related ?? []}
    loading={relatedLoading}
    onecho={trackEcho}
    onrelated={trackRelated}
    onnudge={args.nudge}
    onnudgerequested={trackNudge}
    doIts={args.doIts}
    ondoit={args.doIt}
    doItBlocked={args.doItBlocked}
  />

  {#if failed}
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
    <ContextBackground {context} onopen={track} />
  {/if}
</div>
