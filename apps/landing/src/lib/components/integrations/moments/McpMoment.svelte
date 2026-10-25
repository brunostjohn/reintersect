<script module lang="ts">
  const ROW = "grid grid-cols-[1rem_minmax(0,1fr)] items-start gap-x-3 text-sm leading-5";

  const ICON = "inline-flex h-5 w-4 shrink-0 items-center justify-center [&>*]:shrink-0";

  const LABEL = "line-clamp-2 min-w-0 break-words text-sm leading-5 tabular-nums";

  const RAIL =
    "absolute bottom-0 start-2 top-5 w-px origin-top -translate-x-1/2 bg-muted-foreground/30";

  const STACK = "grid min-w-0 justify-items-start [&>*]:[grid-area:1/1]";
</script>

<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  import { MCP_MOMENT } from "./content";
  import MomentGlyph from "./MomentGlyph.svelte";
  import "./moments.css";

  const { section, server, worked, search, sheet, toolRunning, toolUsed, reply } = MCP_MOMENT;
</script>

{#snippet serverTile()}
  <span
    class="flex size-6 shrink-0 items-center justify-center rounded-[20%] border bg-muted/40 text-muted-foreground"
  >
    <MomentGlyph id="server" class="size-3.5" strokeWidth={1.75} />
  </span>
{/snippet}

<div
  class="flex h-full flex-col gap-4 p-3.5 @[40rem]:p-5 @[52rem]:flex-row @[52rem]:items-center @[52rem]:gap-6 @[52rem]:p-6"
>
  <section
    class="shrink-0 overflow-hidden rounded-xl border border-muted-foreground/20 @[52rem]:w-[21rem]"
  >
    <header
      class="hidden flex-wrap items-center gap-x-3 gap-y-2 border-b border-muted-foreground/20 px-4 py-3 @[52rem]:flex"
    >
      <div class="min-w-0 flex-1 basis-48">
        <h2 class="text-sm font-medium">{section.title}</h2>
        <p class="mt-px text-[13px] text-muted-foreground">{section.description}</p>
      </div>
      <div class="ml-auto flex shrink-0 items-center gap-2">
        <span
          class="inline-flex h-8 items-center gap-1.5 rounded-full border border-input bg-background px-3 text-[13px] font-medium"
        >
          <Icon id="plus" size={14} class="size-3.5" />
          {section.add}
        </span>
      </div>
    </header>
    <div class="-mt-px">
      <div class="flex items-center gap-3 px-4 py-3">
        <span class="flex shrink-0">{@render serverTile()}</span>
        <span class="min-w-0 flex-1">
          <span class="block truncate text-sm font-medium">{server.name}</span>
          <span class="mt-px block truncate text-[13px] text-muted-foreground"
            >{server.detail}</span
          >
        </span>
        <Icon id="chevron-right" size={16} class="size-4 shrink-0 text-muted-foreground" />
      </div>
    </div>
  </section>

  <div class="flex min-w-0 flex-1 flex-col">
    <span
      class="flex max-w-full items-start gap-1.5 self-start text-sm tabular-nums text-muted-foreground"
    >
      <span class="grid min-w-0 text-pretty">{worked}</span>
      <Icon id="chevron-down" size={16} class="mt-0.5 size-4 shrink-0 rotate-180" />
    </span>

    <div class="pt-3">
      <div class="relative pb-3 text-muted-foreground">
        <span aria-hidden="true" class={RAIL}></span>
        <div class={ROW}>
          <span class={ICON}>
            <Icon id="search" size={16} class="size-4 @[52rem]:hidden" />
            <Icon id="chevron-down" size={16} class="hidden size-4 rotate-180 @[52rem]:block" />
          </span>
          <span class="flex min-w-0 items-baseline leading-5">
            <span class={LABEL}>{search.label}</span>
          </span>
        </div>
        <div class="ms-7 hidden pt-1 @[52rem]:block">
          <ul class="divide-y overflow-hidden rounded-md border bg-muted/30 text-xs">
            <li class="flex flex-col gap-1.5 px-3 py-2">
              <p class="text-pretty break-words leading-5 text-foreground/90">{search.useCase}</p>
              <ul class="flex flex-wrap items-center gap-x-3 gap-y-1">
                <li class="flex min-w-0 items-center gap-1.5 leading-5 text-muted-foreground">
                  <span
                    class="inline-flex size-4 shrink-0 items-center justify-center text-muted-foreground"
                  >
                    <MomentGlyph id="server" class="size-3.5" />
                  </span>
                  <span class="truncate">{server.name}</span>
                </li>
              </ul>
            </li>
          </ul>
        </div>
      </div>

      <div class="relative pb-3 text-muted-foreground">
        <span aria-hidden="true" class={RAIL} data-int-rail style:--int-delay="120ms"></span>
        <div class={ROW}>
          <span class={ICON}><Icon id="file-code" size={16} class="size-4" /></span>
          <span class="flex min-w-0 items-baseline leading-5">
            <span class={LABEL}>{sheet}</span>
          </span>
        </div>
      </div>

      <div class="relative text-muted-foreground" data-int-rise style:--int-delay="300ms">
        <div class={ROW}>
          <span class={[ICON, STACK, "place-items-center"]}>
            <span class="inline-flex" data-int-before style:--int-delay="240ms">
              <MomentGlyph id="server" class="size-4" />
            </span>
            <span class="inline-flex" data-int-pop style:--int-delay="240ms">
              <MomentGlyph id="server" class="size-4" />
            </span>
          </span>
          <span class={["flex min-w-0 items-baseline leading-5", STACK]}>
            <span class={LABEL} data-int-before style:--int-delay="240ms">{toolRunning}</span>
            <span class={LABEL} data-int-after style:--int-delay="240ms">{toolUsed}</span>
          </span>
        </div>
      </div>
    </div>

    <div class="hidden pt-3 text-foreground @[40rem]:block" data-int-rise style:--int-delay="820ms">
      <p class="leading-[1.65]">{reply}</p>
    </div>
  </div>
</div>
