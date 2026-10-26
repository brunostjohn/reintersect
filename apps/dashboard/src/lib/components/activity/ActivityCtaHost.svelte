<script module lang="ts">
  export type ActivityCtaStatus = "loading" | "ready" | "missing" | "failed";
</script>

<script lang="ts">
  import type { ActivitySubjectKind } from "@reintersect/effect/schema";
  import type { Snippet } from "svelte";
  import type { HeaderSlots } from "./types";
  import Check from "@lucide/svelte/icons/check";
  import CloudOff from "@lucide/svelte/icons/cloud-off";
  import Ghost from "@lucide/svelte/icons/ghost";
  import X from "@lucide/svelte/icons/x";
  import { m } from "@reintersect/copy/messages";
  import { Button, Skeleton } from "@reintersect/ui";
  import ActivityPaneState from "./ActivityPaneState.svelte";

  interface Props {
    kind: ActivitySubjectKind;
    title: string;
    slots: HeaderSlots;
    status: ActivityCtaStatus;
    missing: string;
    statement?: string | null;
    context?: string | null;
    handled?: string | null;
    handledTone?: "done" | "declined";
    handledLink?: Snippet;
    onretry?: () => void;
    facts?: Snippet;
    lead?: Snippet;
    actions?: Snippet;
    source?: Snippet;
  }

  const {
    kind,
    title,
    slots,
    status,
    missing,
    statement = null,
    context = null,
    handled = null,
    handledTone = "done",
    handledLink,
    onretry,
    facts,
    lead,
    actions,
    source,
  }: Props = $props();
</script>

<div
  class="flex h-full min-h-0 w-full flex-col"
  data-activity-live={kind}
  data-activity-cta={status}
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

  <article class="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain">
    {#if status === "failed"}
      <ActivityPaneState icon={CloudOff} title={m.activity_detail_load_failed()} role="alert">
        {#snippet action()}
          {#if onretry}
            <Button variant="outline" size="sm" class="h-8 px-3 text-[13px]" onclick={onretry}>
              {m.common_actions_try_again()}
            </Button>
          {/if}
        {/snippet}
      </ActivityPaneState>
    {:else if status === "missing"}
      <ActivityPaneState icon={Ghost} title={missing} data-cta-missing="" />
    {:else}
      <div
        class="mx-auto flex w-full max-w-[40rem] flex-col px-4 pb-10 pt-6 [@container_activity_(min-width:48rem)]:px-6 [@container_activity_(min-width:48rem)]:pt-10"
        data-cta-body=""
      >
        {#if status === "ready"}
          <section class="flex flex-col" data-cta-bar="">
            {#if lead}
              <span
                class="mb-4 flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted text-lg text-muted-foreground [&_svg]:size-5"
                aria-hidden="true"
                data-cta-lead=""
              >
                {@render lead()}
              </span>
            {/if}
            {#if statement}
              <p
                class="text-balance text-lg font-semibold leading-7 tracking-tight text-foreground"
                data-cta-statement=""
              >
                {statement}
              </p>
            {/if}
            {#if facts}
              <ul
                class="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm leading-5 text-muted-foreground first:mt-0 [&:not(:has(li))]:hidden"
                data-cta-facts=""
              >
                {@render facts()}
              </ul>
            {/if}
            {#if context}
              <p
                class="mt-1.5 max-w-[60ch] text-pretty text-sm leading-6 text-muted-foreground first:mt-0"
                data-cta-context=""
              >
                {context}
              </p>
            {/if}
            {#if handled}
              <p
                class="mt-5 flex items-center gap-2 text-sm leading-5 text-foreground first:mt-0"
                role="status"
                data-cta-handled={handledTone}
              >
                {#if handledTone === "declined"}
                  <X class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                {:else}
                  <Check class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                {/if}
                <span class="min-w-0">
                  {handled}
                  {#if handledLink}
                    <span aria-hidden="true"> · </span>{@render handledLink()}
                  {/if}
                </span>
              </p>
            {:else if actions}
              <div
                class="mt-5 flex flex-wrap items-center gap-2 first:mt-0 [&:not(:has(*))]:hidden"
                data-cta-actions=""
              >
                {@render actions()}
              </div>
            {/if}
          </section>
          {#if source}
            <div class="mt-10 flex flex-col gap-10 [&:not(:has(*))]:hidden" data-cta-sources="">
              {@render source()}
            </div>
          {/if}
        {:else}
          <div class="flex flex-col" aria-hidden="true" data-cta-skeleton="">
            <Skeleton class="mb-4 size-10 rounded-lg" />
            <Skeleton class="h-6 w-72 max-w-full" />
            <Skeleton class="mt-2 h-4 w-48" />
            <Skeleton class="mt-2 h-4 w-96 max-w-full" />
            <div class="mt-5 flex gap-2">
              <Skeleton class="h-10 w-28 rounded-md" />
              <Skeleton class="h-10 w-24 rounded-md" />
            </div>
            <Skeleton class="mt-10 h-4 w-40" />
            {#each [0, 1, 2] as row (row)}
              <div class="mt-3 flex gap-3">
                <Skeleton class="size-8 shrink-0 rounded-full" />
                <div class="flex flex-1 flex-col gap-1.5 pt-1">
                  <Skeleton class="h-3 w-28" />
                  <Skeleton class="h-3 w-3/4" />
                </div>
              </div>
            {/each}
          </div>
        {/if}
      </div>
    {/if}
  </article>
</div>
