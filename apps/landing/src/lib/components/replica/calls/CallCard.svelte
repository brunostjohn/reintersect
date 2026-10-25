<script lang="ts">
  import type { CallCardDisplay } from "$lib/components/replica/types";
  import Icon from "$lib/components/Icon.svelte";
  import Grow from "$lib/components/replica/base/Grow.svelte";
  import {
    arrivalOpen,
    arrivalStyle,
    clamp01,
    EASE_OUT,
    segment,
  } from "$lib/components/replica/base/motion";
  import { TARGETS } from "$lib/components/replica/targets";
  import { PEOPLE } from "$lib/story/fixtures";
  import CallTopic from "./CallTopic.svelte";
  import { CALL_COPY, endedAfterLabel, peopleCountLabel, recapCountsLabel } from "./strings";

  interface Props {
    display: CallCardDisplay;
    compact?: boolean;
  }

  const { display, compact = false }: Props = $props();

  const STATUS =
    "flex min-w-0 flex-wrap items-center gap-x-1.5 text-xs leading-4 text-muted-foreground";
  const ACTION =
    "inline-flex h-7 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-md border border-input bg-background px-3 text-sm font-medium";
  const JOIN_GAP =
    "mt-[calc(0.625rem*var(--stay))] @[24rem]/call:ml-[calc(0.75rem*var(--stay))] @[24rem]/call:mt-0";
  const LEAVE_END = 0.3;

  const call = $derived(display.call);
  const ended = $derived(EASE_OUT(clamp01(display.ended)));
  const leave = $derived(EASE_OUT(segment(display.ended, [0, LEAVE_END])));
  const recap = $derived(segment(display.ended, [LEAVE_END, 1]));
  const people = $derived(peopleCountLabel(call.people.length));
  const minutes = $derived(Math.max(1, Number.parseInt(call.duration, 10) || 1));
  const filed = $derived(Math.max(0, ...display.topics.map(({ progress }) => progress)));
</script>

<Grow progress={arrivalOpen(display.progress)}>
  <div class="relative" style={arrivalStyle(display.progress)}>
    <div class="relative isolate px-4 pb-0.5 pt-3" data-chat-call={call.id}>
      <div class="flex gap-3">
        <div class="flex w-8 shrink-0 justify-center">
          <span class="grid size-8 place-items-center rounded-full bg-muted text-muted-foreground">
            <Icon id="phone" size={16} class="size-4" />
          </span>
        </div>

        <div class="min-w-0 flex-1">
          <div class="flex min-w-0 items-center gap-2">
            <p class="truncate text-sm font-semibold leading-5">{PEOPLE[call.startedBy].name}</p>
            <p
              class={[
                "shrink-0 leading-none text-muted-foreground",
                compact ? "text-[0.65rem]" : "text-xs",
              ]}
            >
              <time>{call.startedAt}</time>
            </p>
          </div>

          <div class="@container/call mt-1">
            <div
              class="flex flex-col items-start rounded-xl border border-border/70 px-3 py-2.5 @[24rem]/call:flex-row @[24rem]/call:items-center"
              data-demo={TARGETS.callCard}
            >
              <div class="flex w-full min-w-0 flex-1 flex-col gap-0.5">
                <p class="line-clamp-2 text-pretty text-sm font-medium leading-5">{call.title}</p>

                <div class="grid [&>*]:[grid-area:1/1]">
                  {#if ended < 1}
                    <p class={STATUS} style:opacity={1 - ended}>
                      <span
                        class="size-1.5 shrink-0 rounded-full bg-brand-600 dark:bg-brand-300"
                        aria-hidden="true"
                      ></span>
                      <span class="tabular-nums">{CALL_COPY.live}</span>
                      <span aria-hidden="true">·</span>
                      <span class="tabular-nums">{people}</span>
                    </p>
                  {/if}

                  {#if ended > 0}
                    <p class={STATUS} style:opacity={ended}>
                      <span class="tabular-nums">{endedAfterLabel(minutes)}</span>
                      <span aria-hidden="true">·</span>
                      <span class="tabular-nums">{people}</span>
                    </p>
                  {/if}
                </div>

                <Grow progress={arrivalOpen(recap)}>
                  <div class="mt-1.5 min-w-0" style={arrivalStyle(recap)} data-chat-call-detail="">
                    <div class="flex flex-col gap-1.5" data-demo={TARGETS.callRecap}>
                      <div class="flex flex-col gap-1">
                        <h3 class="text-sm font-semibold [text-wrap:balance]">
                          {call.recap.headline}
                        </h3>
                        <p
                          class="line-clamp-3 text-sm leading-relaxed text-foreground/90 [text-wrap:pretty]"
                        >
                          {call.recap.overview}
                        </p>
                      </div>

                      <p class="text-xs text-muted-foreground tabular-nums">
                        {recapCountsLabel(call.recap)}
                      </p>
                    </div>

                    {#if display.topics.length > 0}
                      <Grow progress={arrivalOpen(filed)}>
                        <div class="flex flex-wrap items-center gap-x-3 gap-y-1 pt-2">
                          {#each display.topics as topic (topic.topic.conversation)}
                            <CallTopic display={topic} />
                          {/each}
                        </div>
                      </Grow>
                    {/if}
                  </div>
                </Grow>
              </div>

              {#if leave < 1}
                <div
                  class={["grid shrink-0", JOIN_GAP]}
                  style:--stay={1 - leave}
                  style:grid-template-rows="{1 - leave}fr"
                  style:grid-template-columns="{1 - leave}fr"
                >
                  <div class={["min-h-0 min-w-0", leave > 0 && "overflow-hidden"]}>
                    <span class={ACTION} style:opacity={1 - leave}>{CALL_COPY.join}</span>
                  </div>
                </div>
              {/if}
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</Grow>
