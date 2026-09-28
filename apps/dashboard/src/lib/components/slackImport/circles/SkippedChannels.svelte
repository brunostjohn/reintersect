<script lang="ts">
  import type { CirclesDraft } from "./circlesDraft.svelte";
  import type { ShownSkipReason } from "./types";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import { m } from "@reintersect/copy/messages";
  import { Collapsible, cn } from "@reintersect/ui";
  import { channelLabel } from "$lib/components/slackImport/format";

  interface Props {
    draft: CirclesDraft;
    open?: boolean;
    editable?: boolean;
  }

  let { draft, open = $bindable(false), editable = true }: Props = $props();

  const REASON_LABELS: Record<ShownSkipReason, string> = {
    archived: m.slack_import_skipped_reason_archived(),
    empty: m.slack_import_skipped_reason_empty(),
    botFeed: m.slack_import_skipped_reason_bot_feed(),
    user: m.slack_import_skipped_reason_user(),
  };

  const total = $derived(draft.skipped.length);
</script>

{#if total > 0}
  <Collapsible.Root bind:open class="rounded-xl border border-border/70">
    <Collapsible.Trigger
      class="flex w-full items-center gap-2 rounded-xl px-3.5 py-3 text-left text-[13px] transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-4"
    >
      <ChevronRight
        class={cn(
          "size-3.5 shrink-0 text-muted-foreground transition-transform duration-150 motion-reduce:transition-none",
          open && "rotate-90",
        )}
        aria-hidden="true"
      />
      <span class="font-medium">{m.common_status_skipped()}</span>
      <span class="text-muted-foreground tabular-nums"
        >{m.slack_import_count_channels({ count: total })}</span
      >
    </Collapsible.Trigger>

    <Collapsible.Content>
      <div class="flex flex-col gap-4 px-3.5 pt-1 pb-3.5 sm:px-4">
        {#each draft.skippedByReason as section (section.reason)}
          <section class="flex flex-col gap-1" aria-label={REASON_LABELS[section.reason]}>
            <h3 class="text-[13px] text-muted-foreground">{REASON_LABELS[section.reason]}</h3>
            <ul class="flex flex-col">
              {#each section.channels as channel (channel.id)}
                <li class="flex min-h-8 items-center gap-3">
                  <span class="min-w-0 flex-1 truncate text-[13px]"
                    >{channelLabel(channel.name)}</span
                  >
                  {#if editable}
                    <button
                      type="button"
                      class="shrink-0 rounded-md px-2 py-1 text-[13px] text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      aria-label={m.slack_import_skipped_include_as_own_label({
                        channel: channelLabel(channel.name),
                      })}
                      onclick={() => draft.includeAsOwn(channel.id)}
                    >
                      {m.slack_import_skipped_include_as_own()}
                    </button>
                  {/if}
                </li>
              {/each}
            </ul>
          </section>
        {/each}
      </div>
    </Collapsible.Content>
  </Collapsible.Root>
{/if}
