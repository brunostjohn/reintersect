<script lang="ts">
  import type {
    CallDoIt,
    CallEcho,
    CallEchoKind,
    CallNudgeOutcome,
    DoItStart,
  } from "$lib/components/calls/types";
  import { m } from "@reintersect/copy/messages";
  import { doItFor } from "$lib/components/calls/room/liveDoIts";
  import ContextEchoRow from "./ContextEchoRow.svelte";
  import ContextSection from "./ContextSection.svelte";

  interface Props {
    echoes: readonly CallEcho[];
    onopen: (kind: CallEchoKind) => void;
    onnudge?: (memberId: string) => Promise<CallNudgeOutcome>;
    onnudgerequested?: () => void;
    doIts?: readonly CallDoIt[];
    ondoit?: (echo: CallEcho) => Promise<DoItStart>;
    doItBlocked?: boolean;
  }

  const {
    echoes,
    onopen,
    onnudge,
    onnudgerequested,
    doIts = [],
    ondoit,
    doItBlocked,
  }: Props = $props();
</script>

<ContextSection title={m.calls_panel_context_section_now()} count={echoes.length}>
  <ul class="-mx-2 flex flex-col" aria-label={m.calls_panel_context_echoes_label()}>
    {#each echoes as echo (echo.id)}
      <li class="min-w-0">
        <ContextEchoRow
          {echo}
          onopen={() => onopen(echo.kind)}
          {onnudge}
          {onnudgerequested}
          doIt={doItFor(doIts, echo.id)}
          {ondoit}
          {doItBlocked}
        />
      </li>
    {/each}
  </ul>
</ContextSection>
