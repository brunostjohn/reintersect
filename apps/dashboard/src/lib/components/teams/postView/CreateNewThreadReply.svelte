<script lang="ts">
  import type { HTMLAttributes } from "svelte/elements";
  import type { EmojiPick } from "$lib/customEmoji";
  import { Tiptap, type TiptapController } from "@reintersect/tiptap-svelte";
  import { cn } from "@reintersect/ui/utils";
  import CreateNewThreadReplyActions from "$lib/components/teams/postView/CreateNewThreadReplyActions.svelte";
  import UserAvatar from "$lib/components/ui/UserAvatar.svelte";
  import { useSendKeyPreferences } from "$lib/preferences";

  interface Props extends HTMLAttributes<HTMLDivElement> {
    controller: TiptapController;
    onSend: () => void;
    onAttachFile: () => void;
    onInsertEmoji: (pick: EmojiPick) => void;
    teamId?: string | null;
    onEmojiPickerOpenChange: (open: boolean) => void;
    readyToSend: boolean;
    class?: string;
  }

  const {
    controller,
    onSend,
    onAttachFile,
    onInsertEmoji,
    teamId = null,
    onEmojiPickerOpenChange,
    readyToSend,
    class: className,
    ...rest
  }: Props = $props();

  const sendKeys = useSendKeyPreferences();
</script>

<div
  {...rest}
  class={cn(
    "mb-2 mt-2 flex flex-col gap-2 overflow-x-hidden px-2 [flex:initial] sm:mb-4 sm:px-4",
    className,
  )}
>
  <div class="flex items-center gap-1">
    <UserAvatar sizes="24px" class="mb-auto mr-1 size-6" placeholderClass="text-[0.6rem]" />
    <div
      {@attach controller.scrollTarget}
      class="flex w-[calc(100%-2rem)] items-end justify-end gap-2 [-webkit-box-pack:end] [flex-flow:wrap]"
    >
      <Tiptap
        {controller}
        class="ml-1 w-full min-w-0 flex-1 [flex-basis:max-content] sm:ml-0"
        fuckYourPadding
      />
      <CreateNewThreadReplyActions
        {onSend}
        {onAttachFile}
        {onInsertEmoji}
        {teamId}
        {onEmojiPickerOpenChange}
        {readyToSend}
        sendsOnEnter={sendKeys.repliesSendOnEnter}
      />
    </div>
  </div>
</div>
