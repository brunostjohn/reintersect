<script lang="ts">
  import type { CallRelated, CallRelatedKind } from "@reintersect/backend/schema";
  import type {
    CallDoIt,
    CallEcho,
    CallEchoKind,
    CallNudgeOutcome,
    DoItStart,
  } from "$lib/components/calls/types";
  import { m } from "@reintersect/copy/messages";
  import { Skeleton } from "@reintersect/ui";
  import ContextNow from "./ContextNow.svelte";
  import ContextRelatedRow from "./ContextRelatedRow.svelte";
  import ContextSection from "./ContextSection.svelte";
  import { relatedHeading } from "./callContextModel";
  import { CONTEXT_GLYPH } from "./contextStyles";

  interface Props {
    topics: readonly string[];
    echoes: readonly CallEcho[];
    related: readonly CallRelated[];
    loading?: boolean;
    onecho: (kind: CallEchoKind) => void;
    onrelated: (kind: CallRelatedKind) => void;
    onnudge?: (memberId: string) => Promise<CallNudgeOutcome>;
    onnudgerequested?: () => void;
    doIts?: readonly CallDoIt[];
    ondoit?: (echo: CallEcho) => Promise<DoItStart>;
    doItBlocked?: boolean;
  }

  const {
    topics,
    echoes,
    related,
    loading = false,
    onecho,
    onrelated,
    onnudge,
    onnudgerequested,
    doIts,
    ondoit,
    doItBlocked,
  }: Props = $props();

  const waiting = $derived(loading && related.length === 0);
</script>

<ContextSection
  title={relatedHeading(topics)}
  count={echoes.length + related.length + (waiting ? 1 : 0)}
>
  <div class="flex flex-col">
    <ContextNow
      {echoes}
      onopen={onecho}
      {onnudge}
      {onnudgerequested}
      {doIts}
      {ondoit}
      {doItBlocked}
    />

    {#if related.length > 0}
      <ul class="-mx-2 flex flex-col" aria-label={m.calls_panel_context_related_label()}>
        {#each related as row (row.id)}
          <li class="min-w-0">
            <ContextRelatedRow related={row} onopen={() => onrelated(row.kind)} />
          </li>
        {/each}
      </ul>
    {:else if waiting}
      <div
        class="flex min-w-0 gap-2 py-1.5 text-[13px] leading-snug"
        role="status"
        aria-label={m.calls_panel_context_related_loading()}
      >
        <span class="{CONTEXT_GLYPH} w-3.5" aria-hidden="true"></span>
        <span class="flex h-[1lh] min-w-0 flex-1 items-center">
          <Skeleton tag="span" class="h-2.5 w-3/5" />
        </span>
      </div>
    {/if}
  </div>
</ContextSection>
