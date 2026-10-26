<script module lang="ts">
  export type ActivityCtaStatus = "loading" | "ready" | "missing" | "failed";
</script>

<script lang="ts">
  import type { ActivitySubjectKind } from "@reintersect/effect/schema";
  import type { Snippet } from "svelte";
  import type { HeaderSlots } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { Button, Skeleton } from "@reintersect/ui";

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
    body?: Snippet;
    actions?: Snippet;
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
    body,
    actions,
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

  <article class="min-h-0 flex-1 overflow-y-auto overscroll-contain">
    <div
      class="mx-auto flex w-full max-w-2xl flex-col gap-4 px-4 py-5 [@container_activity_(min-width:48rem)]:px-6"
    >
      {#if status === "ready"}
        <ul
          class="flex flex-col gap-1 text-[13px] leading-5 text-muted-foreground"
          data-cta-facts=""
        >
          {@render facts()}
        </ul>
        {@render body?.()}
        {#if context}
          <p class="text-pretty text-[13px] leading-5 text-muted-foreground" data-cta-context="">
            {context}
          </p>
        {/if}
        {#if handled}
          <p class="text-[13px] leading-5 text-muted-foreground" role="status" data-cta-handled="">
            {handled}
          </p>
        {:else if actions}
          <div class="flex flex-wrap items-center gap-2" data-cta-actions="">
            {@render actions()}
          </div>
        {/if}
      {:else if status === "failed"}
        <div class="flex items-center gap-2 text-[13px] text-muted-foreground" role="alert">
          <p class="min-w-0 flex-1">{m.activity_detail_load_failed()}</p>
          {#if onretry}
            <Button variant="ghost" size="sm" class="h-7 px-2 text-[13px]" onclick={onretry}>
              {m.common_actions_try_again()}
            </Button>
          {/if}
        </div>
      {:else if status === "missing"}
        <p class="text-[13px] text-muted-foreground" role="status" data-cta-missing="">{missing}</p>
      {:else}
        <div class="flex flex-col gap-3" aria-hidden="true">
          <Skeleton class="h-3.5 w-48" />
          <Skeleton class="h-3.5 w-36" />
          <Skeleton class="h-3.5 w-40" />
          <Skeleton class="mt-1 h-8 w-28 rounded-md" />
        </div>
      {/if}
    </div>
  </article>
</div>
