<script lang="ts">
  import type { Snippet } from "svelte";
  import ArrowRight from "@lucide/svelte/icons/arrow-right";
  import Bell from "@lucide/svelte/icons/bell";
  import BellOff from "@lucide/svelte/icons/bell-off";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import ChevronUp from "@lucide/svelte/icons/chevron-up";
  import LinkIcon from "@lucide/svelte/icons/link";
  import ListIcon from "@lucide/svelte/icons/list";
  import ListFilter from "@lucide/svelte/icons/list-filter";
  import MessageSquareText from "@lucide/svelte/icons/message-square-text";
  import PanelRightOpen from "@lucide/svelte/icons/panel-right-open";
  import { m } from "@reintersect/copy/messages";
  import { DropdownContextMenu } from "@reintersect/ui";
  import { untrack } from "svelte";
  import { goto } from "$app/navigation";
  import { useChatInteraction } from "$lib/components/circleChat/chat/chatInteraction.svelte";
  import { useAppLog } from "./appLogState.svelte";
  import { useAppStreamSubscriptions } from "./appStreamSubscriptions.svelte";

  interface Props {
    children: Snippet<[Record<string, unknown>]>;
  }

  const { children }: Props = $props();

  const { menu, actions, expansion } = useAppLog();
  const interaction = useChatInteraction();
  const subscriptions = useAppStreamSubscriptions();

  $effect(() => {
    const { open } = menu;

    untrack(() => menu.follow(open));
  });
</script>

<DropdownContextMenu.Root
  bind:dropdownOpen={menu.dropdownOpen}
  bind:contextMenuOpen={menu.contextMenuOpen}
  exclusive
>
  <DropdownContextMenu.Area shouldOpen={menu.shouldOpen}>
    {#snippet child({ props })}
      {@render children({ ...props, tabindex: undefined })}
    {/snippet}
  </DropdownContextMenu.Area>

  {#if menu.open && menu.row}
    {@const row = menu.row}
    {@const thread = row.thread}
    {@const anchorEntryId = thread.anchorEntryId}
    {@const streamId = row.appStreamId}
    {@const stream = subscriptions.streamFor(streamId)}
    {@const expanded = expansion.isOpen(row.key)}

    <DropdownContextMenu.Content
      mobileAccessibleLabel={m.circles_apps_log_row_actions()}
      onCloseAutoFocus={menu.keepFocus}
    >
      {#if thread.moved}
        <DropdownContextMenu.Item closeOnSelect onSelect={() => actions.open(thread.id)}>
          <PanelRightOpen class="me-2 size-4" />
          {m.circle_chat_stream_action_open_conversation()}
        </DropdownContextMenu.Item>
        {#if anchorEntryId !== null}
          <DropdownContextMenu.Item
            closeOnSelect
            onSelect={() => void goto(actions.chatHref(anchorEntryId))}
          >
            <MessageSquareText class="me-2 size-4" />
            {m.circle_chat_stream_action_show_in_chat()}
          </DropdownContextMenu.Item>
        {/if}
        <DropdownContextMenu.Item closeOnSelect onSelect={() => actions.copyLink(thread.id)}>
          <LinkIcon class="me-2 size-4" />
          {m.common_actions_copy_link()}
        </DropdownContextMenu.Item>
      {:else}
        <DropdownContextMenu.Item closeOnSelect onSelect={() => actions.move(thread.id)}>
          <ArrowRight class="me-2 size-4" />
          {m.circles_apps_log_move()}
        </DropdownContextMenu.Item>
      {/if}
      {#if row.expandable}
        <DropdownContextMenu.Item closeOnSelect onSelect={() => expansion.set(row.key, !expanded)}>
          {#if expanded}
            <ChevronUp class="me-2 size-4" />
            {m.circles_apps_log_collapse()}
          {:else}
            <ChevronDown class="me-2 size-4" />
            {m.circles_apps_log_expand()}
          {/if}
        </DropdownContextMenu.Item>
      {/if}
      <DropdownContextMenu.Separator />
      <DropdownContextMenu.Item
        closeOnSelect
        onSelect={() => interaction.toggleFocus(thread.id, "tag")}
      >
        {#if interaction.isFocused(thread.id)}
          <ListIcon class="me-2 size-4" />
          {m.circles_apps_log_unfocus()}
        {:else}
          <ListFilter class="me-2 size-4" />
          {m.circles_apps_log_focus()}
        {/if}
      </DropdownContextMenu.Item>
      {#if stream && subscriptions.canSubscribe(streamId)}
        <DropdownContextMenu.Separator />
        <DropdownContextMenu.Item closeOnSelect onSelect={() => subscriptions.toggle(streamId)}>
          {#if subscriptions.isSubscribed(streamId)}
            <BellOff class="me-2 size-4" />
            {m.circles_apps_log_unsubscribe({ name: stream.name })}
          {:else}
            <Bell class="me-2 size-4" />
            {m.circles_apps_log_subscribe({ name: stream.name })}
          {/if}
        </DropdownContextMenu.Item>
      {/if}
    </DropdownContextMenu.Content>
  {/if}
</DropdownContextMenu.Root>
