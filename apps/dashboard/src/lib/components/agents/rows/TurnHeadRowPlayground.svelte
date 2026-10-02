<script lang="ts">
  import type { AgentEventRow } from "$lib/components/agents/model";
  import type { ZeroVirtualListController } from "$lib/components/zero";
  import TurnHeadRow from "./TurnHeadRow.svelte";

  type SpanState = "loading" | "error" | "empty" | "populated";

  interface Props {
    span?: SpanState;
  }

  const { span = "populated" }: Props = $props();

  const MESSAGE_ID = "assistant-story";

  const TURN_HEIGHT_PX = 8 + 232;

  const controller = $derived(
    span === "error"
      ? undefined
      : ({
          spanOf: (key: string) =>
            span === "loading" || key !== MESSAGE_ID
              ? undefined
              : {
                  startIndex: 0,
                  endIndex: 3,
                  start: 0,
                  end: TURN_HEIGHT_PX,
                  size: TURN_HEIGHT_PX,
                },
        } as unknown as ZeroVirtualListController<AgentEventRow>),
  );

  const permalinkID = $derived(span === "empty" ? null : MESSAGE_ID);
</script>

<main class="min-h-[22rem] bg-background py-10 text-foreground">
  <div data-permalink-target={permalinkID === null ? undefined : ""}>
    <TurnHeadRow messageId={MESSAGE_ID} {controller} {permalinkID} />
  </div>

  <div class="mx-auto flex h-[232px] w-full max-w-3xl flex-col gap-3 px-0 pb-12 md:px-6">
    <p class="text-sm text-muted-foreground">Worked for 12s.</p>
    <p class="text-sm leading-relaxed">
      I traced the override order before changing anything. The bundled stylesheet paints the
      viewport black, the inline style on the scrollable element wins over it, and the host div
      inherits whatever card it lands in.
    </p>
  </div>
</main>
