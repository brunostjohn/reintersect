<script lang="ts">
  import type { ContinuityRow } from "./engine";
  import type { UnfinishedConversation } from "./useSuggestionSignals.svelte";
  import EyeOff from "@lucide/svelte/icons/eye-off";
  import X from "@lucide/svelte/icons/x";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, DropdownContextMenu, Shimmer, Timestamp } from "@reintersect/ui";
  import { resolve } from "$app/paths";
  import { useConversationReadState } from "$lib/components/agents/hooks";
  import { isConversationAwaitingApproval } from "$lib/components/agents/model";
  import { AgentAvatar, ConversationStatusIcon, UnreadDot } from "$lib/components/agents/rows";
  import { useRowInteractive } from "$lib/hooks";
  import { useAgentConversationPrefetchIntent } from "$lib/prefetches/useAgentConversationPrefetch.svelte";
  import { testIdProps } from "$lib/utils";
  import { continuityReason, pullRequestBadgeLabel } from "./continuityReason";

  interface Props {
    row: ContinuityRow;
    conversation: UnfinishedConversation;
    position: number;
    onOpen: (row: ContinuityRow, position: number) => void;
    onDismiss: (row: ContinuityRow, position: number) => void;
  }

  const { row, conversation, position, onOpen, onDismiss }: Props = $props();

  let rowElement = $state<HTMLAnchorElement>();

  const interactive = useRowInteractive(() => rowElement ?? null);
  const prefetch = useAgentConversationPrefetchIntent(() => ({
    id: row.conversationId,
    origin: conversation,
    enabled: interactive.ready,
  }));
  const readState = useConversationReadState(() => conversation);

  const mountedAt = Date.now();
  const isWaiting = $derived(isConversationAwaitingApproval(conversation));
  const reason = $derived(continuityReason({ row, waiting: isWaiting, now: mountedAt }));
  const pullRequestBadge = $derived(pullRequestBadgeLabel(row));
</script>

<DropdownContextMenu.Root>
  <DropdownContextMenu.Area shouldOpen={() => interactive.ready}>
    {#snippet child({ props })}
      <div
        {...props}
        {@attach prefetch.intent}
        class={cn(
          "group/row group/agent relative transition-colors",
          "[@media(hover:hover){&:hover}]:bg-muted",
        )}
      >
        <a
          bind:this={rowElement}
          href={resolve(`/agents/${row.conversationId}`)}
          onclick={() => onOpen(row, position)}
          class="flex h-14 items-center gap-3 py-0 pl-4 pr-14 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          {...testIdProps("agentContinuityRow")}
        >
          <AgentAvatar conversationId={row.conversationId} class="size-8 shrink-0" />

          <div class="min-w-0 flex-1">
            <p class={cn("truncate text-sm font-medium", readState.hasUnread && "font-semibold")}>
              {row.title}
            </p>
            {#if reason.label !== null || reason.mono !== null}
              <p
                class="mt-0.5 flex min-w-0 items-center gap-1.5 overflow-hidden text-[13px] text-muted-foreground"
              >
                {#if reason.label !== null}
                  <Shimmer as="span" active={reason.shimmer} class="min-w-0 truncate">
                    {reason.label}
                  </Shimmer>
                {/if}
                {#if reason.label !== null && reason.mono !== null}
                  <span aria-hidden="true" class="max-sm:hidden">·</span>
                {/if}
                {#if reason.mono !== null}
                  <span
                    class={cn(
                      "font-mono text-[11px]",
                      reason.label === null ? "min-w-0 truncate" : "shrink-0 max-sm:hidden",
                    )}
                  >
                    {reason.mono}
                  </span>
                {/if}
              </p>
            {/if}
          </div>

          <div class="flex shrink-0 items-center gap-1.5">
            {#if pullRequestBadge !== null}
              <span
                class="shrink-0 rounded-full border px-1.5 text-[11px] font-medium leading-4 text-muted-foreground"
              >
                {pullRequestBadge}
              </span>
            {/if}
            {#if row.isRunning && !isWaiting}
              <span class="sr-only">{m.agents_row_responding()}</span>
            {/if}
            {#if readState.hasUnread}
              <UnreadDot
                {readState}
                selfClass="size-2 rounded-full bg-brand-600 dark:bg-brand-300"
              />
            {/if}
            <span class="grid size-4 shrink-0 place-items-center">
              <ConversationStatusIcon
                {isWaiting}
                isGenerating={row.isRunning}
                hasError={row.hasError}
                class={cn("size-3.5", row.isRunning && "text-brand-600 dark:text-brand-300")}
              />
            </span>
            <Timestamp
              variant="timeOfDay"
              time={row.lastMessageAt}
              live={interactive.ready}
              size="xs"
              class={cn(
                "w-[4.75rem] shrink-0 text-right tabular-nums max-sm:hidden",
                readState.hasUnread && "font-medium text-foreground",
              )}
            />
          </div>
        </a>

        <Button
          variant="ghost"
          size="icon"
          disabled={!interactive.ready}
          aria-label={m.agents_continuity_hide()}
          class="absolute right-3 top-1/2 size-8 -translate-y-1/2 rounded-full text-muted-foreground hover:text-foreground"
          onclick={() => onDismiss(row, position)}
        >
          <X class="size-4" />
        </Button>
      </div>
    {/snippet}
  </DropdownContextMenu.Area>
  <DropdownContextMenu.Content>
    <DropdownContextMenu.Item onSelect={() => onDismiss(row, position)}>
      <EyeOff class="mr-2 size-4" />
      <span>{m.agents_continuity_hide()}</span>
    </DropdownContextMenu.Item>
  </DropdownContextMenu.Content>
</DropdownContextMenu.Root>
