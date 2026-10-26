<script module lang="ts">
  export type ActivityCtaStatus = "loading" | "ready" | "missing" | "failed";
</script>

<script lang="ts">
  import type { ActivitySubjectKind } from "@reintersect/effect/schema";
  import type { Snippet } from "svelte";
  import type { HeaderSlots } from "./types";
  import CloudOff from "@lucide/svelte/icons/cloud-off";
  import Ghost from "@lucide/svelte/icons/ghost";
  import { m } from "@reintersect/copy/messages";
  import { Button, Skeleton } from "@reintersect/ui";
  import ActivityPaneState from "./ActivityPaneState.svelte";

  interface Props {
    kind: ActivitySubjectKind;
    title: string;
    slots: HeaderSlots;
    status: ActivityCtaStatus;
    missing: string;
    context?: string | null;
    handled?: string | null;
    onretry?: () => void;
    facts: Snippet;
    actions?: Snippet;
    source?: Snippet;
  }

  const {
    kind,
    title,
    slots,
    status,
    missing,
    context = null,
    handled = null,
    onretry,
    facts,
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
        class="flex w-full max-w-2xl flex-col gap-5 px-3 py-4 [@container_activity_(min-width:48rem)]:px-4"
        data-cta-body=""
      >
        {#if status === "ready"}
          <section
            class="flex flex-col gap-2.5 rounded-lg border border-border/60 px-3 py-2.5"
            data-cta-bar=""
          >
            <ul
              class="flex flex-wrap items-center gap-x-4 gap-y-0.5 text-[13px] leading-5 text-muted-foreground"
              data-cta-facts=""
            >
              {@render facts()}
            </ul>
            {#if context}
              <p
                class="text-pretty text-[13px] leading-5 text-muted-foreground"
                data-cta-context=""
              >
                {context}
              </p>
            {/if}
            {#if handled}
              <p class="text-[13px] leading-5 text-foreground/85" role="status" data-cta-handled="">
                {handled}
              </p>
            {:else if actions}
              <div class="flex flex-wrap items-center gap-2" data-cta-actions="">
                {@render actions()}
              </div>
            {/if}
          </section>
          {@render source?.()}
        {:else}
          <div class="flex flex-col gap-3" aria-hidden="true">
            <Skeleton class="h-3.5 w-48" />
            <Skeleton class="h-3.5 w-36" />
            <Skeleton class="h-3.5 w-40" />
            <Skeleton class="mt-1 h-8 w-28 rounded-md" />
          </div>
        {/if}
      </div>
    {/if}
  </article>
</div>
