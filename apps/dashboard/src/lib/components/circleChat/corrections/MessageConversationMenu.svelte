<script lang="ts">
  import type { ChatMessageRow } from "$lib/components/circleChat/types";
  import type { ConversationTarget } from "./correctionOptions";
  import ArrowRightLeft from "@lucide/svelte/icons/arrow-right-left";
  import CircleMinus from "@lucide/svelte/icons/circle-minus";
  import MessageSquarePlus from "@lucide/svelte/icons/message-square-plus";
  import Split from "@lucide/svelte/icons/split";
  import { m } from "@reintersect/copy/messages";
  import { DropdownContextMenu, IsPhone } from "@reintersect/ui";
  import { useChatInteraction } from "$lib/components/circleChat/chat/chatInteraction.svelte";
  import ConversationPicker from "./ConversationPicker.svelte";
  import { messageCorrectionTarget } from "./correctionOptions";
  import { useConversationCorrections } from "./corrections.svelte";

  interface Props {
    row: ChatMessageRow;
    onclose: () => void;
  }

  const { row, onclose }: Props = $props();

  const phone = new IsPhone();
  const interaction = useChatInteraction();
  const corrections = useConversationCorrections();

  const target = $derived(messageCorrectionTarget(row));
  const from = $derived(target.kind === "filed" ? target.conversation : null);
  const messageIds = $derived([row.messageId]);

  const moveTo = (to: ConversationTarget) => {
    onclose();
    corrections.moveTo({ messageIds, from, to });
  };

  const moveToNew = (current: ConversationTarget) => {
    onclose();
    corrections.moveToNew({ messageId: row.messageId, from: current });
  };
</script>

{#if from === null}
  <DropdownContextMenu.Item
    closeOnSelect
    onSelect={() => corrections.startConversation(row.messageId)}
  >
    <MessageSquarePlus class="mr-2 size-4" />
    {m.circle_chat_machine_start()}
  </DropdownContextMenu.Item>
{/if}

<DropdownContextMenu.Sub mobileTitle={m.circle_chat_machine_move_to()}>
  <DropdownContextMenu.SubTrigger>
    <ArrowRightLeft class="mr-2 size-4" />
    {m.circle_chat_machine_move_to()}
  </DropdownContextMenu.SubTrigger>
  <DropdownContextMenu.SubContent class="p-0 md:w-72">
    <ConversationPicker
      teamId={interaction.teamId}
      label={m.circle_chat_machine_picker_label()}
      exclude={from === null ? [] : [from.postId]}
      autofocus={!phone.current}
      onpick={moveTo}
      onnew={from === null ? undefined : () => moveToNew(from)}
    />
  </DropdownContextMenu.SubContent>
</DropdownContextMenu.Sub>

{#if from}
  <DropdownContextMenu.Item closeOnSelect onSelect={() => corrections.unfile({ messageIds, from })}>
    <CircleMinus class="mr-2 size-4" />
    {m.circle_chat_machine_unfile()}
  </DropdownContextMenu.Item>

  <DropdownContextMenu.Item
    closeOnSelect
    onSelect={() => corrections.split({ postId: from.postId, fromMessageId: row.messageId })}
  >
    <Split class="mr-2 size-4" />
    {m.circle_chat_machine_split()}
  </DropdownContextMenu.Item>
{/if}
