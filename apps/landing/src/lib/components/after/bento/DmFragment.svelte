<script module lang="ts">
  const SECTION_LABEL = "text-xs font-semibold uppercase text-muted-foreground";

  const SECTION_COUNT = "text-xs tabular-nums text-muted-foreground";

  const PROMISE_TEXT =
    "line-clamp-3 min-w-0 max-w-full text-pretty text-[13px] leading-5 text-foreground/75 [overflow-wrap:anywhere]";

  const ROW_TITLE =
    "line-clamp-2 min-w-0 max-w-full flex-1 text-pretty text-[13px] leading-5 text-foreground/75 [overflow-wrap:anywhere]";
</script>

<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  import Avatar from "$lib/components/replica/base/Avatar.svelte";
  import PhaseGlyph from "$lib/components/replica/base/PhaseGlyph.svelte";
  import { PEOPLE } from "$lib/story/fixtures";
  import { DM_CONTEXT } from "./content";
  import LucideGlyph from "./LucideGlyph.svelte";
</script>

<div class="flex h-full w-full min-w-0 flex-col bg-background">
  <div class="relative flex h-12 shrink-0 items-center gap-1 border-b border-border/70 pl-4 pr-12">
    <p class="min-w-0 flex-1 truncate text-sm font-medium text-foreground">{DM_CONTEXT.title}</p>
    <span class="absolute right-3 top-0 flex h-12 items-center">
      <span
        class="flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground"
      >
        <LucideGlyph id="panel-right-close" class="size-4" />
      </span>
    </span>
  </div>

  <div class="min-h-0 flex-1 overflow-hidden px-4 pt-2">
    <div class="flex flex-col gap-6">
      <section class="flex flex-col gap-1">
        <div class="flex h-6 items-center gap-2">
          <p class={SECTION_LABEL}>{DM_CONTEXT.promisesLabel}</p>
          <span class={SECTION_COUNT}>{DM_CONTEXT.promises.length}</span>
        </div>
        <ul class="flex flex-col">
          {#each DM_CONTEXT.promises as promise, index (promise.id)}
            <li>
              <div
                class="-mx-2 flex min-h-9 items-center gap-1 rounded-md px-2 py-1.5"
                data-bento-flash
                style:--i={index}
              >
                <div class="flex min-w-0 flex-1 items-start gap-1.5">
                  <span class="flex h-5 shrink-0 items-center">
                    <Avatar person={PEOPLE[promise.owner]} size={16} />
                  </span>
                  <div class="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span class={PROMISE_TEXT}>{promise.text}</span>
                    <span
                      class="flex min-w-0 items-center gap-1 text-xs leading-4 text-muted-foreground"
                    >
                      <LucideGlyph id="calendar-clock" class="size-3 shrink-0" />
                      {promise.due}
                    </span>
                  </div>
                </div>
                {#if promise.mine}
                  <span
                    class="flex size-7 shrink-0 items-center justify-center rounded-full text-muted-foreground"
                  >
                    <Icon id="ellipsis" size={16} class="size-4" />
                  </span>
                {/if}
              </div>
            </li>
          {/each}
        </ul>
      </section>

      <section class="flex flex-col gap-1">
        <div class="flex h-6 items-center gap-2">
          <p class={SECTION_LABEL}>{DM_CONTEXT.waitingLabel}</p>
          <span class={SECTION_COUNT}>{DM_CONTEXT.waiting.length}</span>
        </div>
        <ul class="flex flex-col">
          {#each DM_CONTEXT.waiting as item (item.id)}
            <li>
              <div class="-mx-2 flex min-h-9 flex-col justify-center rounded-md px-2 py-1.5">
                <span class="flex min-w-0 items-start gap-1.5">
                  <span class="flex h-5 w-4 shrink-0 items-center justify-center" data-bento-flip>
                    <PhaseGlyph phase="waiting" size={14} />
                  </span>
                  <span class="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span class="flex min-w-0 items-start gap-1.5">
                      <span class={ROW_TITLE}>{item.title}</span>
                      <span
                        class="flex h-5 shrink-0 items-center text-[11px] tabular-nums text-muted-foreground"
                      >
                        {item.age}
                      </span>
                    </span>
                    <span class="min-w-0 truncate text-xs leading-4 text-muted-foreground">
                      <span class="font-medium text-foreground/80">{item.side}</span>
                      <span>·</span>
                      <span>{item.circle.emoji} {item.circle.name}</span>
                    </span>
                  </span>
                </span>
              </div>
            </li>
          {/each}
        </ul>
      </section>
    </div>
  </div>
</div>
