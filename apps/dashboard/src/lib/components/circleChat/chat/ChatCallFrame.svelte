<script lang="ts">
  import type { Snippet } from "svelte";
  import Phone from "@lucide/svelte/icons/phone";
  import { Timestamp } from "@reintersect/ui";
  import ChatRowFlash from "./ChatRowFlash.svelte";

  interface Props {
    callId: string;
    author: string;
    at: number;
    title: string;
    live?: boolean;
    headline?: string | null;
    icon?: typeof Phone;
    status?: Snippet;
    action?: Snippet;
    children?: Snippet;
  }

  const {
    callId,
    author,
    at,
    title,
    live = false,
    headline = null,
    icon: Icon = Phone,
    status,
    action,
    children,
  }: Props = $props();
</script>

<div class="relative isolate px-4 pb-0.5 pt-3" data-chat-call={callId}>
  <ChatRowFlash />

  <div class="flex gap-3">
    <div class="flex w-8 shrink-0 justify-center">
      <span class="grid size-8 place-items-center rounded-full bg-muted text-muted-foreground">
        <Icon class="size-4" aria-hidden="true" />
      </span>
    </div>

    <div class="min-w-0 flex-1">
      <div class="flex min-w-0 items-center gap-2">
        <p class="truncate text-sm font-semibold leading-5">{author}</p>
        <Timestamp size="xs" time={at} variant="timeOfDay" live={false} class="shrink-0" />
      </div>

      <div class="@container/call mt-1 max-w-xl">
        <div
          class="flex flex-col items-start gap-2.5 rounded-xl border border-border/70 px-3 py-2.5 @[24rem]/call:flex-row @[24rem]/call:items-center @[24rem]/call:gap-3"
        >
          <div class="flex w-full min-w-0 flex-1 flex-col gap-0.5">
            <p class="line-clamp-2 text-pretty text-sm font-medium leading-5">{title}</p>
            {#if status}
              <p
                class="flex min-w-0 flex-wrap items-center gap-x-1.5 text-xs leading-4 text-muted-foreground"
              >
                {#if live}
                  <span
                    class="size-1.5 shrink-0 rounded-full bg-brand-600 dark:bg-brand-300"
                    aria-hidden="true"
                  ></span>
                {/if}
                {@render status()}
              </p>
            {/if}
            {#if headline}
              <p class="line-clamp-2 text-pretty text-[13px] leading-5 text-foreground/80">
                {headline}
              </p>
            {/if}
            {#if children}
              <div class="mt-1.5 min-w-0" data-chat-call-detail="">{@render children()}</div>
            {/if}
          </div>

          {@render action?.()}
        </div>
      </div>
    </div>
  </div>
</div>
