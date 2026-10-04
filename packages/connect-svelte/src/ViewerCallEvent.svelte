<script lang="ts">
  import type { ViewCallEventRow } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { Option, pipe, Record } from "effect";
  import { useConnectHydration } from "./connectHydration.svelte";
  import { callMovedLabel } from "./viewerCallFormat";
  import { callFactsLabel } from "./viewerCalls";
  import { useViewerContent } from "./viewerContentStore.svelte";

  interface Props {
    event: ViewCallEventRow;
  }

  const { event }: Props = $props();

  const LINK_CLASS =
    "shrink-0 text-inherit underline-offset-2 transition-colors hover:text-foreground hover:underline focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

  const viewer = useViewerContent();
  const hydration = useConnectHydration();

  const call = $derived(
    pipe(
      Option.fromNullable(viewer),
      Option.flatMap(({ resources }) => Record.get(resources.calls, event.callId)),
      Option.getOrUndefined,
    ),
  );
  const recapHref = $derived(call?.recapPath ?? null);
  const facts = $derived(call?.status === "ended" ? callFactsLabel(call) : null);
  const movedTo = $derived(
    event.callScheduledFor === null
      ? null
      : callMovedLabel(event.callScheduledFor, hydration.current),
  );
</script>

{#if event.eventKind === "callStarted"}
  <span class="shrink-0">{m.calls_recap_event_started_call()}</span>
{:else if event.eventKind === "callMoved"}
  {#if movedTo}
    <span class="min-w-0 truncate tabular-nums"
      >{m.calls_recap_event_moved_call({ time: movedTo })}</span
    >
  {/if}
{:else}
  {#if recapHref}
    <a href={recapHref} class={LINK_CLASS}>{m.calls_recap_event_call_ended()}</a>
  {:else}
    <span class="shrink-0">{m.calls_recap_event_call_ended()}</span>
  {/if}
  {#if facts}
    <span class="min-w-0 truncate tabular-nums">· {facts}</span>
  {/if}
{/if}
