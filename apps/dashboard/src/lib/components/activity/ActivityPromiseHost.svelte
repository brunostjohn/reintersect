<script module lang="ts">
  const NAMES = new Intl.ListFormat("en", { style: "long", type: "conjunction" });

  const ROW = "flex min-h-6 min-w-0 items-center gap-2";

  const ICON = "flex w-4 shrink-0 items-center justify-center";

  const OVERDUE = "text-amber-600 dark:text-amber-400";
</script>

<script lang="ts">
  import type { ActivityEntry, HeaderSlots } from "./types";
  import ArrowUpRight from "@lucide/svelte/icons/arrow-up-right";
  import CalendarClock from "@lucide/svelte/icons/calendar-clock";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, Skeleton } from "@reintersect/ui";
  import PromiseWhySummary from "$lib/components/dms/promises/PromiseWhySummary.svelte";
  import { PROMISE_GLYPHS } from "$lib/components/dms/promises/promiseChipParts";
  import { isPromisePastDue, promiseDueLabel } from "$lib/components/dms/promises/promises";
  import ActivityFace from "./ActivityFace.svelte";
  import { useActivityPromise } from "./activityPromise.svelte";
  import { untitledLabel } from "./activityReasons";

  interface Props {
    entry: ActivityEntry;
    slots: HeaderSlots;
    ondone: () => void;
    ondrop: () => void;
  }

  const { entry, slots, ondone, ondrop }: Props = $props();

  const now = Date.now();

  const promise = useActivityPromise(() => entry);

  const view = $derived(promise.current);
  const title = $derived(view?.text ?? entry.title ?? untitledLabel(entry.subjectKind));
  const dueLabel = $derived(view ? promiseDueLabel(view.dueAt, now) : null);
  const overdue = $derived(
    view !== null && view.state === "open" && isPromisePastDue(view.dueAt, now),
  );
  const toNames = $derived(NAMES.format(view?.to.map(({ firstName }) => firstName) ?? []));
  const ClosedGlyph = $derived(PROMISE_GLYPHS[view?.state ?? "open"]);
  const probableMark = $derived(view?.probable ? "" : undefined);
  const status = $derived.by(() => {
    if (view) return view.state;
    if (promise.failed) return "failed";

    return promise.settled ? "missing" : "loading";
  });
</script>

<div
  class="flex h-full min-h-0 w-full flex-col"
  data-activity-live="promise"
  data-activity-promise={status}
>
  <header
    class="flex min-w-0 shrink-0 items-center gap-1 border-b border-border/70 py-2 pe-2 ps-3 [@container_activity_(min-width:48rem)]:ps-4"
  >
    {@render slots.leading()}
    <div class="flex min-w-0 flex-1 flex-col gap-0.5">
      <h2 class="truncate text-sm font-semibold leading-5 text-foreground">{title}</h2>
      {@render slots.reason()}
    </div>
    {@render slots.actions()}
  </header>

  <article class="min-h-0 flex-1 overflow-y-auto overscroll-contain">
    <div
      class="mx-auto flex w-full max-w-2xl flex-col gap-4 px-4 py-5 [@container_activity_(min-width:48rem)]:px-6"
    >
      {#if view}
        <p class="text-pretty text-[15px] leading-6 text-foreground" data-promise-text="">
          {view.text}
        </p>

        <ul class="flex flex-col gap-1 text-[13px] leading-5 text-muted-foreground">
          {#if dueLabel}
            <li class={cn(ROW, overdue && OVERDUE)} data-promise-due={overdue ? "overdue" : "due"}>
              <span class={ICON}><CalendarClock class="size-3.5" aria-hidden="true" /></span>
              <span class="min-w-0 truncate tabular-nums">{dueLabel}</span>
            </li>
          {/if}

          {#if view.mine && view.to.length > 0}
            <li class={ROW} data-promise-people="to" data-promise-probable={probableMark}>
              <span class="flex shrink-0 items-center -space-x-1">
                {#each view.to as person (person.id)}
                  <ActivityFace {person} class="size-4" />
                {/each}
              </span>
              <span class="min-w-0 truncate">
                {view.probable
                  ? m.activity_promise_probably_to({ names: toNames })
                  : m.activity_promise_to({ names: toNames })}
              </span>
            </li>
          {:else if view.mine && view.probable}
            <li class={ROW} data-promise-people="you" data-promise-probable="">
              <span class={ICON} aria-hidden="true"></span>
              <span class="min-w-0 truncate">{m.activity_promise_probably_yours()}</span>
            </li>
          {:else if !view.mine && view.owner}
            <li class={ROW} data-promise-people="by" data-promise-probable={probableMark}>
              <span class={ICON}><ActivityFace person={view.owner} class="size-4" /></span>
              <span class="min-w-0 truncate">
                {view.probable
                  ? m.activity_promise_probably_by({ name: view.owner.firstName })
                  : m.activity_promise_by({ name: view.owner.firstName })}
              </span>
            </li>
          {/if}

          {#if view.href}
            <li class={ROW}>
              <span class={ICON}><ArrowUpRight class="size-3.5" aria-hidden="true" /></span>
              <a
                href={view.href}
                class="min-w-0 truncate rounded-sm underline-offset-2 transition-colors hover:text-foreground hover:underline focus-visible:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                data-promise-source={view.source}
              >
                {view.source === "call"
                  ? m.activity_promise_open_recap()
                  : m.activity_promise_open_message()}
              </a>
            </li>
          {/if}
        </ul>

        {#if view.state === "open"}
          <div class="flex items-center gap-2" data-promise-actions="">
            <Button size="sm" class="h-8 px-3 text-[13px]" onclick={ondone}>
              {m.dm_extras_promise_action_done()}
            </Button>
            {#if view.mine}
              <Button variant="ghost" size="sm" class="h-8 px-3 text-[13px]" onclick={ondrop}>
                {m.dm_extras_promise_action_drop()}
              </Button>
            {/if}
          </div>
        {:else if view.closedByReintersect}
          <div
            class="rounded-lg border border-border/60 px-3 py-2.5"
            data-promise-closed="reintersect"
          >
            <PromiseWhySummary
              text={view.text}
              state={view.state}
              change={view.closedByReintersect}
              dueAt={view.dueAt}
              {now}
            />
          </div>
        {:else}
          <p
            class="flex items-center gap-2 text-[13px] leading-5 text-muted-foreground"
            data-promise-closed="person"
          >
            <span class={ICON}><ClosedGlyph class="size-3.5" aria-hidden="true" /></span>
            {view.state === "done" ? m.dm_extras_promise_done() : m.dm_extras_promise_dropped()}
          </p>
        {/if}
      {:else if status === "failed"}
        <div class="flex items-center gap-2 text-[13px] text-muted-foreground" role="alert">
          <p class="min-w-0 flex-1">{m.activity_promise_load_failed()}</p>
          <Button variant="ghost" size="sm" class="h-7 px-2 text-[13px]" onclick={promise.retry}>
            {m.common_actions_try_again()}
          </Button>
        </div>
      {:else if status === "missing"}
        <p class="text-[13px] text-muted-foreground" role="status">
          {m.activity_promise_missing()}
        </p>
      {:else}
        <div class="flex flex-col gap-3" aria-hidden="true">
          <Skeleton class="h-4 w-3/4" />
          <Skeleton class="h-3.5 w-32" />
          <Skeleton class="h-3.5 w-40" />
        </div>
      {/if}
    </div>
  </article>
</div>
