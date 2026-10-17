<script module lang="ts">
  const REPLIER_FACES = 3;
  const BAR_INSET_PX = 12;
  const BAR_TOP_PX = -2;
</script>

<script lang="ts">
  import type { ChatAnchorRow } from "$lib/components/circleChat/types";
  import { m } from "@reintersect/copy/messages";
  import { cn, DropdownContextMenu, Timestamp } from "@reintersect/ui";
  import { StatusChip } from "$lib/components/circleChat/primitives";
  import { ActorAvatar, ActorChip } from "$lib/components/identity";
  import { useHover, useRowInteractive } from "$lib/hooks";
  import { shouldOpenRichContentContextMenu } from "$lib/richContentContextMenu";
  import { useAnchorReactions } from "./anchorReactions.svelte";
  import ChatAnchorMenu from "./ChatAnchorMenu.svelte";
  import ChatMessageActions from "./ChatMessageActions.svelte";
  import ChatReactions from "./ChatReactions.svelte";
  import ChatRowFlash from "./ChatRowFlash.svelte";
  import { formatLastActivity } from "./chatGrouping";
  import { useChatInteraction } from "./chatInteraction.svelte";
  import { copyConversationLink } from "./chatRowActions";
  import { useChatRowMenu } from "./chatRowMenu.svelte";
  import { useTapReveal } from "./tapReveal.svelte";

  interface Props {
    row: ChatAnchorRow;
    now?: number;
  }

  const { row, now }: Props = $props();

  const interaction = useChatInteraction();
  const reactions = useAnchorReactions(() => row);
  const sharedMenu = useChatRowMenu();

  let rowElement = $state<HTMLElement | null>(null);
  const interactive = useRowInteractive(() => rowElement);
  const hover = useHover(() => interactive.ready);
  const tap = useTapReveal(
    () => rowElement,
    () => interactive.ready,
  );

  let dropdownOpen = $state(false);
  let contextMenuOpen = $state(false);
  let emojiPickerOpen = $state(false);

  const conversation = $derived(row.conversation);
  const conversationId = $derived(conversation.conversationId);
  const menuOpen = $derived(
    sharedMenu === undefined
      ? dropdownOpen || contextMenuOpen
      : sharedMenu.isOpenFor(conversationId),
  );
  const pinned = $derived(tap.pinned || emojiPickerOpen || menuOpen);
  const active = $derived(interactive.ready && (hover.current || pinned));
  const rowClass = $derived(
    cn("block px-4 pb-0.5 pt-3 transition-colors", active && "bg-muted/30"),
  );

  const faces = $derived(row.repliers.slice(0, REPLIER_FACES));
  const lastReply = $derived(
    row.lastReplyAt === null
      ? null
      : formatLastActivity({ at: row.lastReplyAt, now: now ?? Date.now() }),
  );
  const activity = $derived.by(() => {
    if (row.replyCount === 0) return m.circle_chat_stream_anchor_no_replies();

    const replies = m.common_counts_replies({ count: row.replyCount });

    return lastReply === null
      ? replies
      : m.circle_chat_stream_anchor_activity({ replies, time: lastReply });
  });

  const openConversation = () => {
    interaction.openConversation(conversationId, "anchor");
  };
  const openIntent = $derived(interaction.paneIntent?.attach({ postId: conversationId }));

  const open = (event: MouseEvent) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;

    event.preventDefault();
    openConversation();
  };

  const copyLink = () => {
    copyConversationLink({ teamSlug: interaction.teamSlug, postId: conversationId });
  };

  $effect(() => sharedMenu?.register(conversationId, () => row));
</script>

<div
  class="relative isolate [-webkit-tap-highlight-color:transparent]"
  data-chat-anchor={conversationId}
  bind:this={rowElement}
  {@attach hover.attachment}
>
  <ChatRowFlash />

  {#if sharedMenu}
    <div class={rowClass}>
      {@render body()}
    </div>

    {@render actions(() => sharedMenu.openFrom(conversationId))}
  {:else}
    <DropdownContextMenu.Root bind:dropdownOpen bind:contextMenuOpen exclusive>
      <DropdownContextMenu.Area
        disabled={!interactive.ready}
        shouldOpen={shouldOpenRichContentContextMenu}
        class={rowClass}
      >
        {@render body()}
      </DropdownContextMenu.Area>

      {@render actions()}

      {#if dropdownOpen || contextMenuOpen}
        <ChatAnchorMenu {row} />
      {/if}
    </DropdownContextMenu.Root>
  {/if}
</div>

{#snippet body()}
  <div class="flex gap-3">
    <div class="w-8 shrink-0">
      <ActorAvatar identity={row.author.identity} sizes="32px" class="size-8" presence />
    </div>

    <div class="min-w-0 flex-1">
      <div class="flex min-w-0 items-center gap-2 lg:pr-48">
        <p class="truncate text-sm font-semibold leading-5">{row.author.name}</p>
        <ActorChip identity={row.author.identity} size="row" />
        <Timestamp
          size="xs"
          time={row.createdAt}
          variant="timeOfDay"
          live={false}
          class="shrink-0"
        />
      </div>

      <div
        class={cn(
          "relative mt-1 flex max-w-xl flex-col gap-1 rounded-xl border border-border/70 px-3 py-2.5 transition-colors hover:bg-muted/40",
          menuOpen && "bg-muted/40",
        )}
        data-chat-anchor-card=""
      >
        <div class="flex min-w-0 items-center gap-3">
          <a
            href={conversation.href}
            class={cn(
              "min-w-0 truncate rounded-sm text-sm font-semibold leading-5 after:absolute after:inset-0 after:rounded-xl focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring",
              conversation.titleSource === "machine" ? "text-muted-foreground" : "text-foreground",
            )}
            aria-label={m.circle_chat_label_open({ title: conversation.title })}
            data-sveltekit-preload-data={openIntent === undefined ? undefined : "off"}
            onclick={open}
            {@attach openIntent}
          >
            {conversation.title}
          </a>
          <StatusChip
            status={conversation.status}
            size="row"
            live={interactive.ready}
            class="relative z-10 ml-auto max-w-48 shrink-0"
          />
        </div>

        {#if row.openingText.trim() !== ""}
          <p class="line-clamp-2 text-pretty text-[13px] leading-5 text-foreground/80">
            {row.openingText}
          </p>
        {/if}

        <div class="flex min-w-0 items-center gap-2 text-xs leading-4 text-muted-foreground">
          {#if faces.length > 0}
            <span class="flex shrink-0 items-center" aria-hidden="true">
              {#each faces as face (face.actorId)}
                <ActorAvatar
                  identity={face.identity}
                  sizes="16px"
                  class="-ml-1 size-4 ring-2 ring-background first:ml-0"
                />
              {/each}
            </span>
          {/if}
          <span class="truncate tabular-nums">{activity}</span>
        </div>
      </div>

      {#if row.reactions.length > 0}
        <ChatReactions
          groups={row.reactions}
          onReact={reactions.react}
          onUnreact={reactions.unreact}
          live={interactive.ready}
          class="mt-1"
        />
      {/if}
    </div>
  </div>
{/snippet}

{#snippet actions(onMore?: () => void)}
  {#if interactive.ready}
    <ChatMessageActions
      open={active}
      {pinned}
      inset={BAR_INSET_PX}
      top={BAR_TOP_PX}
      bind:emojiPickerOpen
      onReact={(emoji) => reactions.react(emoji, "reaction_picker")}
      onCopyLink={copyLink}
      onOpenConversation={openConversation}
      openConversationIntent={openIntent}
      {onMore}
    />
  {/if}
{/snippet}
