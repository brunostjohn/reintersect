<script module lang="ts">
  const CODE_TONES = {
    plain: "text-foreground/85",
    tag: "text-brand-300",
    string: "text-muted-foreground",
  } as const;
</script>

<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  import { SDK_BLOCK, SDK_CODE } from "./content";
</script>

<div class="relative h-full overflow-hidden">
  <div
    class="absolute left-4 right-[-240px] top-4 overflow-hidden rounded-lg border border-muted-foreground/15 bg-muted"
    data-bento-code
  >
    <div class="px-4 py-3 font-mono text-[12px] leading-relaxed">
      {#each SDK_CODE as line (line.id)}
        <div
          class="min-h-[1.625em] whitespace-pre"
          style:padding-inline-start="{line.indent * 2}ch"
        >
          {#each line.parts as part, index (index)}
            <span class={CODE_TONES[part.kind]}>{part.text}</span>
          {/each}
        </div>
      {/each}
    </div>
  </div>

  <article
    class="@container absolute bottom-4 right-4 block w-[min(78%,320px)] min-w-0 whitespace-normal rounded-xl border border-[color:var(--thread-edge,hsl(var(--border)/0.7))] bg-[var(--thread-surface,hsl(var(--background)))] text-sm leading-[21px] text-foreground shadow-[0_18px_32px_-14px_rgb(0_0_0/0.85),0_3px_8px_rgb(0_0_0/0.4)]"
    data-bento-lift
  >
    <div
      class="flex min-w-0 flex-col px-4 pb-4 pt-3.5 [&>:not([data-space])+:not([data-space])]:mt-3"
    >
      <div class="relative flex min-w-0 items-start gap-2">
        <p class="m-0 min-w-0 flex-1 text-base font-semibold leading-[22px] text-foreground">
          {SDK_BLOCK.title}
        </p>
        <div
          class="min-w-0 max-w-[40%] shrink-0 break-words pt-0.5 text-end text-[13px] font-normal leading-[18px] tabular-nums text-tone-neutral"
        >
          <span
            class="inline-flex min-h-5 max-w-full items-center gap-1 rounded-[10px] bg-success/10 px-2 py-0.5 align-middle text-xs font-medium leading-4 text-tone-success"
            data-bento-pop
          >
            <Icon id="circle-check-big" class="size-3" />
            <span class="min-w-0 truncate">{SDK_BLOCK.status}</span>
          </span>
        </div>
      </div>

      <div class="@container/list min-w-0">
        <dl
          class="m-0 grid min-w-0 list-none grid-cols-[minmax(0,1fr)] gap-x-4 gap-y-2 p-0 @[240px]/list:grid-cols-[fit-content(35%)_minmax(0,1fr)]"
        >
          <div class="col-span-full grid grid-cols-subgrid gap-y-0.5 @[240px]/list:gap-y-0">
            <dt
              class="min-w-0 text-[13px] font-normal leading-[18px] text-tone-neutral @[240px]/list:leading-[21px]"
            >
              {SDK_BLOCK.factLabel}
            </dt>
            <dd class="m-0 min-w-0 break-words text-sm font-normal leading-[21px] text-foreground">
              {SDK_BLOCK.factValue}
            </dd>
          </div>
        </dl>
      </div>

      <div class="@container flex min-w-0 flex-col">
        <div
          class="flex min-w-0 flex-col gap-2 @[280px]:flex-row @[280px]:flex-wrap @[280px]:items-center"
        >
          <span
            class="inline-flex h-auto min-h-8 w-full max-w-full shrink-0 select-none items-center justify-center gap-1.5 whitespace-normal rounded-md bg-primary px-3 py-1 text-left text-[13px] font-medium leading-[1.3] text-primary-foreground @[280px]:w-auto"
            data-bento-press
          >
            {SDK_BLOCK.action}
          </span>
        </div>
      </div>
    </div>

    <div
      class="flex min-w-0 flex-col gap-2 border-t border-[color:var(--thread-rule,hsl(var(--border)/0.7))] px-4 py-2.5 text-[13px] font-normal leading-[18px] text-tone-neutral"
    >
      <div class="flex min-w-0 items-start gap-1.5">
        <span class="flex h-[18px] shrink-0 items-center">
          <span
            class="flex size-4 items-center justify-center rounded-[4px] bg-muted text-muted-foreground"
          >
            <Icon id="blocks" class="size-3" />
          </span>
        </span>
        <span class="min-w-0 truncate">{SDK_BLOCK.attribution}</span>
      </div>
    </div>
  </article>
</div>
