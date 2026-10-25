<script module lang="ts">
  import type { StoryCallItemKind } from "$lib/story/types";
  import { cubicBezier } from "$lib/components/replica/base/motion";

  const ITEM_TINT: Record<StoryCallItemKind, string> = {
    action: "text-sky-600 dark:text-sky-400",
    ask: "text-teal-600 dark:text-teal-400",
    agreed: "text-emerald-600 dark:text-emerald-400",
  };

  const ROW_SPAN = [0, 0.3] as const;

  const TEXT_SPAN = [0.3, 0.6] as const;

  const MARK_SPAN = [0.3, 1] as const;

  const MARK_IN_SPAN = [0.3, 0.45] as const;

  const BLOOM = cubicBezier([0.2, 0, 0, 1]);
</script>

<script lang="ts">
  import type { CallItemDisplay } from "$lib/components/replica/types";
  import Icon from "$lib/components/Icon.svelte";
  import { EASE_OUT, lerp, segment } from "$lib/components/replica/base/motion";
  import { TARGETS } from "$lib/components/replica/targets";
  import { PEOPLE } from "$lib/story/fixtures";
  import CallDoIt from "./CallDoIt.svelte";
  import CallGlyph from "./CallGlyph.svelte";
  import { CALL_COPY } from "./strings";

  interface Props {
    display: CallItemDisplay;
  }

  const { display }: Props = $props();

  const item = $derived(display.item);
  const lead = $derived.by(() => {
    if (item.kind === "agreed") return CALL_COPY.agreed;
    if (item.owner) return PEOPLE[item.owner].name;

    return CALL_COPY.anyone;
  });
  const grow = $derived(EASE_OUT(segment(display.progress, ROW_SPAN)));
  const text = $derived(EASE_OUT(segment(display.progress, TEXT_SPAN)));
  const bloom = $derived(BLOOM(segment(display.progress, MARK_SPAN)));
  const arrived = $derived(segment(display.progress, MARK_IN_SPAN));
</script>

<li class="grid min-w-0" style:grid-template-rows="{grow}fr">
  <div class={["min-h-0 min-w-0", grow < 1 && "overflow-hidden"]}>
    <div
      class="relative flex min-w-0 gap-2 rounded-md px-2 py-1.5 text-[13px] leading-snug"
      data-demo={TARGETS.callItem(item.id)}
    >
      <span class="flex h-[1lh] shrink-0 items-center" aria-hidden="true">
        <span
          class={["relative inline-flex size-3.5 items-center justify-center", ITEM_TINT[item.kind]]}
        >
          {#if display.progress < 1}
            <span
              class="absolute inset-0 rounded-full border border-current"
              style:opacity={lerp([0.6, 0], bloom) * arrived}
              style:transform="scale({lerp([0.6, 2.2], bloom)})"
            ></span>
          {/if}
          <span
            class="inline-flex"
            style:opacity={arrived}
            style:transform={bloom < 1 ? `scale(${lerp([0.6, 1], bloom)})` : undefined}
          >
            {#if item.kind === "agreed"}
              <Icon id="handshake" size={14} class="size-3.5" />
            {:else if item.kind === "action"}
              <CallGlyph id="circle-arrow-right" size={14} class="size-3.5" />
            {:else}
              <CallGlyph id="list-plus" size={14} class="size-3.5" />
            {/if}
          </span>
        </span>
      </span>

      <div class="flex min-w-0 flex-1 flex-col" style:opacity={text}>
        <p class="text-left text-foreground [overflow-wrap:anywhere] [text-wrap:pretty]">
          <span class="font-medium">{lead}</span>
          <span class="text-muted-foreground">·</span>
          {item.text}
        </p>

        {#if display.at}
          <span class="mt-0.5 text-[11px] leading-4 text-muted-foreground [overflow-wrap:anywhere]">
            <span class="tabular-nums">{display.at}</span>
          </span>
        {/if}

        {#if item.kind === "ask"}
          <div class="relative mt-1.5 flex min-w-0">
            <CallDoIt display={display.doIt ?? null} variant="inline" />
          </div>
        {/if}
      </div>
    </div>
  </div>
</li>
