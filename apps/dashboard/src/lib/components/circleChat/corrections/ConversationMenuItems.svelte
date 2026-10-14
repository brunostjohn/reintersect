<script lang="ts">
  import type { Snippet } from "svelte";
  import type { ConversationCard } from "$lib/components/circleChat/types";
  import type { ConversationTarget } from "./correctionOptions";
  import Merge from "@lucide/svelte/icons/merge";
  import Pencil from "@lucide/svelte/icons/pencil";
  import { m } from "@reintersect/copy/messages";
  import { DropdownContextMenu, IsPhone } from "@reintersect/ui";
  import { CIRCLE_CHAT_PANE_PAGE_SIZE, getCircleChatPaneEventsPageQuery } from "@reintersect/zero";
  import StatusIcon from "$lib/components/circleChat/settings/StatusIcon.svelte";
  import { useCircleWritable } from "$lib/components/connect/circleWritable.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import ConversationPicker from "./ConversationPicker.svelte";
  import ConversationStatusItems from "./ConversationStatusItems.svelte";
  import { mergedRootMessageIds } from "./correctionOptions";
  import { useConversationCorrections } from "./corrections.svelte";

  interface Props {
    card: ConversationCard;
    teamId: string;
    hasDecision: boolean;
    children?: Snippet;
    onrename: () => void;
    onclose: () => void;
  }

  const { card, teamId, hasDecision, children, onrename, onclose }: Props = $props();

  const phone = new IsPhone();
  const corrections = useConversationCorrections();
  const circleWritable = useCircleWritable();
  const choice = { rename: false };

  const canMerge = $derived(card.kind !== "decision" && card.kind !== "call");
  const latestEvents = useZeroQuery(
    () =>
      canMerge
        ? getCircleChatPaneEventsPageQuery({
            teamId,
            postId: card.postId,
            dir: "backward",
            limit: CIRCLE_CHAT_PANE_PAGE_SIZE,
            start: null,
          })
        : undefined,
    { ttl: "1m" },
  );

  const rename = () => {
    choice.rename = true;
    onrename();
  };

  const mergeInto = (target: ConversationTarget) => {
    onclose();
    corrections.merge({
      sourcePostId: card.postId,
      target,
      messageIds: mergedRootMessageIds(latestEvents.current ?? []),
    });
  };

  const keepRenameFocus = (event: Event) => {
    if (!choice.rename) return;

    choice.rename = false;
    event.preventDefault();
  };
</script>

<DropdownContextMenu.Content
  mobileAccessibleLabel={m.common_a11y_conversation_actions()}
  dropdownAlign="end"
  dropdownSideOffset={6}
  onCloseAutoFocus={keepRenameFocus}
>
  {#if circleWritable.current}
    <DropdownContextMenu.Item closeOnSelect onSelect={rename}>
      <Pencil class="mr-2 size-4" />
      {m.common_actions_rename()}
    </DropdownContextMenu.Item>

    {#if canMerge}
      <DropdownContextMenu.Sub mobileTitle={m.circle_chat_machine_merge_into()}>
        <DropdownContextMenu.SubTrigger>
          <Merge class="mr-2 size-4" />
          {m.circle_chat_machine_merge_into()}
        </DropdownContextMenu.SubTrigger>
        <DropdownContextMenu.SubContent class="p-0 md:w-72">
          <ConversationPicker
            {teamId}
            label={m.circle_chat_machine_picker_label()}
            exclude={[card.postId]}
            autofocus={!phone.current}
            onpick={mergeInto}
          />
        </DropdownContextMenu.SubContent>
      </DropdownContextMenu.Sub>
    {/if}

    <DropdownContextMenu.Sub mobileTitle={m.circle_chat_machine_set_status()}>
      <DropdownContextMenu.SubTrigger>
        <StatusIcon phase={card.status.phase} icon={card.status.icon} class="mr-2 size-4" />
        {m.circle_chat_machine_set_status()}
      </DropdownContextMenu.SubTrigger>
      <DropdownContextMenu.SubContent class="max-h-96 min-w-56 overflow-y-auto md:max-w-72">
        <ConversationStatusItems
          {teamId}
          status={card.status}
          {hasDecision}
          onselect={(option) => corrections.setStatus({ postId: card.postId, option })}
        />
      </DropdownContextMenu.SubContent>
    </DropdownContextMenu.Sub>
  {/if}

  {#if circleWritable.current && children}
    <DropdownContextMenu.Separator />
  {/if}

  {@render children?.()}
</DropdownContextMenu.Content>
