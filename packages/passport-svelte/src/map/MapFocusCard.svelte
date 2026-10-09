<script lang="ts">
  import type { PassportScene } from "#types.ts";
  import { m } from "@reintersect/copy/messages";
  import { prefersReducedMotion } from "svelte/motion";
  import { EASE_OUT } from "#render/map/curves.ts";
  import { focusCardModel } from "./focusCard";

  type CardModel = ReturnType<typeof focusCardModel>;

  interface Props {
    scene: PassportScene;
    index: number | null;
    reducedMotion?: boolean;
    onClear: () => void;
    onSelect: (index: number) => void;
  }

  const { scene, index, reducedMotion, onClear, onSelect }: Props = $props();

  const titleId = $props.id();

  const ENTER_MS = 200;
  const RISE_PX = 8;
  const START_SCALE = 0.98;
  const VIOLET = "text-brand-600 dark:text-brand-500";

  let card = $state<HTMLElement | null>(null);

  const still = $derived(reducedMotion ?? prefersReducedMotion.current);
  const model = $derived(index === null ? null : focusCardModel(scene, index));

  const settle = (_node: Element) => ({
    duration: ENTER_MS,
    easing: EASE_OUT,
    css: (t: number, u: number) =>
      still
        ? `opacity: ${t}`
        : `opacity: ${t}; transform: translateY(${u * RISE_PX}px) scale(${START_SCALE + (1 - START_SCALE) * t})`,
  });

  const hop = (next: number) => {
    onSelect(next);
    card?.focus({ preventScroll: true });
  };
</script>

{#snippet glyph(mark: Pick<CardModel, "glyph" | "yours">, className: string)}
  <svg
    viewBox="-7 -7 14 14"
    aria-hidden="true"
    class={[className, mark.yours ? VIOLET : "text-muted-foreground"]}
  >
    <g
      fill={mark.yours ? "currentColor" : "none"}
      stroke="currentColor"
      stroke-width="1.2"
      stroke-linejoin="round"
    >
      {#if mark.glyph === "circle"}
        <circle r="5" />
      {:else if mark.glyph === "square"}
        <rect x="-4.6" y="-4.6" width="9.2" height="9.2" rx="1.8" />
      {:else if mark.glyph === "diamond"}
        <path d="M0 -6 L6 0 L0 6 L-6 0 Z" />
      {:else}
        <path d="M0 -5.6 L5.4 4 L-5.4 4 Z" />
      {/if}
    </g>
  </svg>
{/snippet}

<div class="pointer-events-none absolute inset-0 @container/focus-card">
  {#if model !== null}
    <section
      bind:this={card}
      tabindex="-1"
      aria-labelledby={titleId}
      class={[
        "pointer-events-auto absolute bottom-[calc(max(1rem,env(safe-area-inset-bottom))+2.75rem)] left-[max(0.75rem,env(safe-area-inset-left))] right-[max(0.75rem,env(safe-area-inset-right))] max-h-[min(52%,340px)]",
        "@[720px]/focus-card:bottom-[max(1rem,env(safe-area-inset-bottom))] @[720px]/focus-card:left-[max(1rem,env(safe-area-inset-left))] @[720px]/focus-card:right-auto @[720px]/focus-card:max-h-[calc(100%-2rem)] @[720px]/focus-card:w-[min(320px,calc(100%-2rem))]",
        "origin-bottom-left overflow-auto overscroll-contain rounded-[14px] bg-card px-4 pb-3 pt-4 text-foreground outline-none",
        "shadow-[0_1px_2px_rgb(9_9_11/0.06),0_10px_32px_rgb(9_9_11/0.1)] dark:bg-zinc-900 dark:shadow-[inset_0_0_0_1px_hsl(var(--border))]",
      ]}
      transition:settle
    >
      <div class="grid grid-cols-[14px_minmax(0,1fr)_28px] items-start gap-x-2.5">
        {@render glyph(model, "mt-[5px] size-3.5")}

        <h2
          id={titleId}
          class="text-[17px] font-[620] leading-[1.35] tracking-[-0.015em] text-balance [overflow-wrap:anywhere]"
        >
          {model.title}
        </h2>

        <button
          type="button"
          class="-mr-2.5 -mt-2 grid size-9 place-items-center rounded-full text-muted-foreground outline-none hover:bg-muted/50 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring @[720px]/focus-card:-mr-1.5 @[720px]/focus-card:-mt-1 @[720px]/focus-card:size-7"
          aria-label={m.passport_focus_clear()}
          onclick={onClear}
        >
          <svg viewBox="0 0 14 14" aria-hidden="true" class="size-3.5">
            <path
              d="M3 3l8 8M11 3l-8 8"
              stroke="currentColor"
              stroke-width="1.6"
              stroke-linecap="round"
              fill="none"
            />
          </svg>
        </button>

        <div
          class="col-span-2 col-start-2 mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] leading-[1.4] text-muted-foreground"
        >
          <span
            class={[
              "inline-flex h-5 items-center rounded-full px-[7px] text-xs font-[550]",
              model.yours
                ? "bg-brand-600/10 text-brand-600 dark:bg-brand-500/[0.16] dark:text-brand-500"
                : "bg-muted/50 text-muted-foreground",
            ]}
          >
            {model.band}
          </span>
          <span>{model.meta}</span>
        </div>
      </div>

      {#if model.connections > 0}
        <div class="mt-3.5 border-t border-border pt-3">
          <p class="mb-1 text-xs font-[550] text-muted-foreground">
            {m.passport_focus_connections({ count: model.connections })}
          </p>

          <div class="-mx-2 grid grid-cols-[max-content_minmax(0,1fr)] gap-x-3">
            {#each model.rows as row, position (row.index)}
              <button
                type="button"
                class={[
                  "col-span-2 grid min-h-9 grid-cols-subgrid items-center rounded-lg px-2 text-left outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring @[720px]/focus-card:min-h-[30px]",
                  !row.repeat && position > 0 && "mt-1.5",
                ]}
                aria-label={m.passport_relation_row({ verb: row.verb, name: row.name })}
                onclick={() => hop(row.index)}
              >
                <span
                  class={[
                    "whitespace-nowrap text-[13px] text-muted-foreground",
                    row.repeat && "invisible",
                  ]}
                >
                  {row.verb}
                </span>
                <span class="flex min-w-0 items-center gap-2 text-[13.5px] font-medium">
                  {@render glyph(row, "size-[9px] shrink-0")}
                  <span class="min-w-0 truncate">{row.name}</span>
                </span>
              </button>
            {/each}
          </div>

          {#if model.more > 0}
            <p class="pb-0.5 pt-1.5 text-xs text-muted-foreground">
              {m.passport_focus_more_on_map({ count: model.more })}
            </p>
          {/if}
        </div>
      {/if}
    </section>
  {/if}
</div>
