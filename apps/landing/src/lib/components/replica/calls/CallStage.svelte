<script lang="ts">
  import type { CallStageDisplay } from "$lib/components/replica/types";
  import Icon from "$lib/components/Icon.svelte";
  import { DEFAULT_VIEWER } from "$lib/components/replica/shell/shell";
  import { TARGETS } from "$lib/components/replica/targets";
  import { circleById, PEOPLE } from "$lib/story/fixtures";
  import CallCaption from "./CallCaption.svelte";
  import CallControls from "./CallControls.svelte";
  import CallDoIt from "./CallDoIt.svelte";
  import CallEchoLine from "./CallEchoLine.svelte";
  import CallGlyph from "./CallGlyph.svelte";
  import CallTile from "./CallTile.svelte";
  import { stageOrder, tileStyle } from "./stage";
  import { CALL_COPY } from "./strings";

  interface Props {
    stage: CallStageDisplay;
    panelOpen: boolean;
    compact: boolean;
  }

  const { stage, panelOpen, compact }: Props = $props();

  const circle = $derived(circleById(stage.call.circle));
  const tiles = $derived(stageOrder(stage.tiles, DEFAULT_VIEWER));
  let stageWidth = $state(0);
  let stageHeight = $state(0);

  const style = $derived(
    tileStyle({
      count: tiles.length,
      compact,
      panel: panelOpen,
      viewport: { width: stageWidth, height: stageHeight },
    }),
  );
  const asked = $derived(stage.call.items.find((item) => item.id === stage.call.request.itemId));
  const asker = $derived(
    stage.call.lines.find((line) => line.id === asked?.lineId)?.person ?? stage.call.startedBy,
  );
  const requestLeave = $derived(
    Math.max(panelOpen ? (stage.request?.leave ?? 0) : 0, stage.request?.yielded ?? 0),
  );
  const followUps = $derived(
    panelOpen ? [] : stage.followUps.filter((display) => display.leave < 1),
  );
  const viewerMuted = $derived(
    stage.tiles.find((tile) => tile.person === DEFAULT_VIEWER)?.muted ?? false,
  );
</script>

<div
  class={["relative flex size-full min-h-0 flex-col gap-3", compact ? "p-2" : "p-3"]}
  data-demo={TARGETS.callStage}
>
  <div class="@container/strip w-full min-w-0 shrink-0">
    <div
      class="flex min-w-0 flex-col items-center gap-2 text-center text-[13px] leading-5 text-foreground @xl/strip:min-h-7 @xl/strip:flex-row @xl/strip:justify-between @xl/strip:gap-6 @xl/strip:text-left [&>:only-child]:mx-auto"
    >
      <div class="flex min-w-0 max-w-full items-center gap-2 @xl/strip:py-1 @xl/strip:text-center">
        <span aria-hidden="true">{circle.emoji}</span>

        <span class="flex min-w-0 flex-col">
          <span class="line-clamp-2 font-medium [text-wrap:balance] @xl/strip:line-clamp-1">
            {stage.call.title}
          </span>
        </span>

        <span class="shrink-0 text-muted-foreground tabular-nums">{stage.elapsed}</span>
      </div>
    </div>
  </div>

  <div class="relative min-h-0 flex-1">
    <div
      class="flex size-full min-h-0 flex-col"
      bind:clientWidth={stageWidth}
      bind:clientHeight={stageHeight}
    >
      <div
        class="flex min-h-0 flex-1 flex-wrap content-center items-center justify-center gap-2 [container-type:size]"
      >
        {#each tiles as tile (tile.person)}
          <CallTile {tile} local={tile.person === DEFAULT_VIEWER} {style} />
        {/each}
      </div>
    </div>

    <div
      class={[
        "pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-end gap-2 pb-2",
        compact ? "px-0" : "px-2",
      ]}
    >
      {#if (stage.echo && stage.echo.leave < 1) || (stage.request && requestLeave < 1) || followUps.length > 0}
        <div
          class="grid w-full min-w-0 items-end [&>*]:[grid-area:1/1]"
          data-demo={TARGETS.callEcho}
        >
          {#if stage.echo && stage.echo.leave < 1}
            <CallEchoLine
              text={stage.call.echo.text}
              meta={stage.call.echo.observed}
              progress={stage.echo.progress}
              leave={stage.echo.leave}
            >
              {#snippet glyph()}
                <Icon id="check-check" size={14} class="size-3.5 text-muted-foreground" />
              {/snippet}
            </CallEchoLine>
          {/if}

          {#if stage.request && asked && requestLeave < 1}
            <CallEchoLine
              text={asked.text}
              meta={CALL_COPY.asked(PEOPLE[asker].firstName)}
              progress={stage.request.progress}
              leave={requestLeave}
              actionTarget={TARGETS.callDoIt}
            >
              {#snippet glyph()}
                <CallGlyph id="list-plus" size={14} class="size-3.5 text-muted-foreground" />
              {/snippet}
              {#snippet action()}
                <CallDoIt display={panelOpen ? null : stage.request} variant="echo" />
              {/snippet}
            </CallEchoLine>
          {/if}

          {#each followUps as display (display.followUp.id)}
            <CallEchoLine
              text={display.followUp.text}
              meta={display.followUp.meta}
              progress={display.progress}
              leave={display.leave}
            >
              {#snippet glyph()}
                <CallGlyph
                  id={display.followUp.kind === "commitment" ? "clock" : "chart-no-axes-column"}
                  size={14}
                  class="size-3.5 text-muted-foreground"
                />
              {/snippet}
            </CallEchoLine>
          {/each}
        </div>
      {/if}

      {#if stage.caption}
        <CallCaption
          line={stage.caption.line}
          progress={stage.caption.progress}
          emerge={stage.caption.emerge ?? 1}
        />
      {/if}
    </div>
  </div>

  <div class="flex shrink-0 justify-center">
    <CallControls muted={viewerMuted} {panelOpen} {compact} />
  </div>
</div>
