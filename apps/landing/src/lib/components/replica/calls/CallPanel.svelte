<script module lang="ts">
  const SECTION_SPAN = [0, 0.3] as const;

  const TAB =
    "inline-flex h-7 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-sm px-1.5 py-1.5 text-[12px] font-medium @[376px]:px-2.5 @[376px]:text-[13px]";
</script>

<script lang="ts">
  import type { CallPanelDisplay, CallStageDisplay } from "$lib/components/replica/types";
  import Icon from "$lib/components/Icon.svelte";
  import { EASE_OUT, segment } from "$lib/components/replica/base/motion";
  import { TARGETS } from "$lib/components/replica/targets";
  import CallGlyph from "./CallGlyph.svelte";
  import CallItemRow from "./CallItemRow.svelte";
  import CallPanelSection from "./CallPanelSection.svelte";
  import { CALL_COPY } from "./strings";

  interface Props {
    panel: CallPanelDisplay;
    stage: CallStageDisplay;
  }

  const { panel, stage }: Props = $props();

  const items = $derived(panel.items.filter((item) => item.progress > 0).reverse());
  const itemsShown = $derived(Math.max(0, ...panel.items.map(({ progress }) => progress)));
  const echoShown = $derived(stage.echo?.progress ?? 0);
  const quiet = $derived(1 - EASE_OUT(Math.max(segment(itemsShown, SECTION_SPAN), echoShown)));
  const echo = $derived(stage.call.echo);
  const followUps = $derived([...stage.followUps].reverse());
</script>

<div class="flex h-full min-h-0 w-full flex-col @container" data-demo={TARGETS.callPanel}>
  <div
    class="grid h-12 shrink-0 grid-cols-[minmax(1.75rem,1fr)_auto_minmax(1.75rem,1fr)] items-center gap-2 border-b border-border/70 px-3"
  >
    <div
      class="col-start-2 inline-flex h-8 min-w-0 items-center justify-start gap-0.5 overflow-x-auto rounded-lg bg-muted/60 p-0.5 text-muted-foreground [scrollbar-width:none]"
    >
      <span class={TAB}>{CALL_COPY.tabs.chat}</span>
      <span class={[TAB, "bg-background text-foreground"]}>{CALL_COPY.tabs.context}</span>
      <span class={TAB}>
        {CALL_COPY.tabs.people}
        <span class="hidden text-[11px] text-muted-foreground tabular-nums @[376px]:inline"
          >{stage.tiles.length}</span
        >
      </span>
    </div>

    <span
      class="col-start-3 inline-flex size-7 items-center justify-center justify-self-end rounded-md text-muted-foreground"
    >
      <Icon id="x" size={16} />
    </span>
  </div>

  <div class="min-h-0 flex-1 overflow-hidden">
    <div class="flex flex-col px-3 pt-4">
      {#if items.length > 0}
        <CallPanelSection
          title={CALL_COPY.thisCall}
          progress={segment(itemsShown, SECTION_SPAN)}
          target={TARGETS.callThisCall}
        >
          {#each items as display (display.item.id)}
            <CallItemRow {display} />
          {/each}
        </CallPanelSection>
      {/if}

      {#if echoShown > 0}
        <CallPanelSection title={CALL_COPY.related} progress={echoShown}>
          {#each followUps as display (display.followUp.id)}
            <li
              class="min-w-0"
              style:opacity={display.progress < 1 ? EASE_OUT(display.progress) : undefined}
            >
              <div
                class="relative flex min-w-0 gap-2 rounded-md px-2 py-1.5 text-[13px] leading-snug"
              >
                <span class="flex h-[1lh] shrink-0 items-center" aria-hidden="true">
                  <CallGlyph
                    id={display.followUp.kind === "commitment" ? "clock" : "chart-no-axes-column"}
                    size={14}
                    class="size-3.5 text-muted-foreground"
                  />
                </span>

                <div class="flex min-w-0 flex-1 flex-col">
                  <p class="text-foreground [overflow-wrap:anywhere] [text-wrap:pretty]">
                    {display.followUp.text}
                  </p>
                  <span class="mt-0.5 text-[11px] leading-4 text-muted-foreground tabular-nums">
                    {display.followUp.meta}
                  </span>
                </div>
              </div>
            </li>
          {/each}
          <li class="min-w-0">
            <div
              class="relative flex min-w-0 gap-2 rounded-md px-2 py-1.5 text-[13px] leading-snug"
            >
              <span class="flex h-[1lh] shrink-0 items-center" aria-hidden="true">
                <Icon id="check-check" size={14} class="size-3.5 text-muted-foreground" />
              </span>

              <div class="flex min-w-0 flex-1 flex-col">
                <p class="text-foreground [overflow-wrap:anywhere] [text-wrap:pretty]">
                  {echo.text}
                </p>
                <span class="mt-0.5 text-[11px] leading-4 text-muted-foreground tabular-nums">
                  {echo.observed}
                </span>
              </div>
            </div>
          </li>
        </CallPanelSection>
      {/if}

      {#if quiet > 0}
        <div class="flex flex-col gap-1 px-3 pt-6 text-center text-[13px]" style:opacity={quiet}>
          <p class="font-medium text-foreground">{CALL_COPY.emptyTitle}</p>
          <p class="text-muted-foreground [text-wrap:pretty]">{CALL_COPY.emptyDescription}</p>
        </div>
      {/if}
    </div>
  </div>
</div>
