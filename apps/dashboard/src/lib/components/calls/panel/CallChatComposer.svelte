<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import type { CallViewerKind } from "$lib/components/calls/types";
  import type { EmojiPick } from "$lib/customEmoji";
  import SmilePlus from "@lucide/svelte/icons/smile-plus";
  import { m } from "@reintersect/copy/messages";
  import {
    createTiptap,
    getDocStatus,
    SEND_BEHAVIOR_CONTEXT_KEY,
    type SendBehaviorContext,
    setIntegrationInsertTarget,
    Tiptap,
    trimJsonContent,
  } from "@reintersect/tiptap-svelte";
  import { Button, cn, IsPhone } from "@reintersect/ui";
  import { setContext, untrack } from "svelte";
  import { useCallNoun } from "$lib/components/calls/callNoun.svelte";
  import ReplySendButton from "$lib/components/teams/postView/ReplySendButton.svelte";
  import { insertPickedEmoji } from "$lib/customEmoji";
  import { useSendKeyPreferences } from "$lib/preferences";
  import CallEmojiPicker from "./CallEmojiPicker.svelte";
  import { CallChatQuotes } from "./callChatQuotes";
  import { useCallChatConversation } from "./callChatSurface.svelte";

  interface Props {
    viewer: CallViewerKind;
    teamId?: string | null;
    onSend: (body: JSONContent) => void;
    disabled?: boolean;
    class?: string;
  }

  const { viewer, teamId = null, onSend, disabled = false, class: className }: Props = $props();

  const callNoun = useCallNoun();

  const sendKeys = useSendKeyPreferences();
  const conversation = useCallChatConversation();
  const isPhone = new IsPhone();

  const sendsOnEnter = $derived(
    viewer === "member" ? sendKeys.messagesSendOnEnter : !isPhone.current,
  );

  setContext(SEND_BEHAVIOR_CONTEXT_KEY, {
    sendsOnEnter: () => sendsOnEnter,
  } satisfies SendBehaviorContext);

  setIntegrationInsertTarget(() => {
    const current = conversation();

    return viewer === "member" && current !== undefined
      ? { kind: "circle", circleId: current.teamId, conversationId: current.postId }
      : undefined;
  });

  const tiptap = createTiptap({
    type: "comments",
    placeholder: m.calls_panel_chat_composer_label({ noun: callNoun() }),
    allowUploads: false,
    mentions: untrack(() => viewer === "member"),
    tables: false,
    integrationBlocks: false,
    extensions: [CallChatQuotes.configure({ callId: () => conversation()?.callId })],
    onSend: () => send(),
  });
  const ready = tiptap.derived((editor) => getDocStatus(editor.state.doc).ready);

  const send = () => {
    if (disabled || !getDocStatus(tiptap.editor.state.doc).ready) return;

    onSend(trimJsonContent(tiptap.getJSON()));
    tiptap.clear();
    tiptap.focus(undefined, { scrollIntoView: false });
  };

  const insertPick = (pick: EmojiPick) => insertPickedEmoji(tiptap.editor, pick);
</script>

<div class={cn("px-3 pb-3", className)}>
  <div
    {@attach tiptap.scrollTarget}
    class="flex flex-col gap-1.5 rounded-xl border border-border/70 bg-muted/40 px-3 pb-2 pt-2.5 transition-colors focus-within:border-border"
  >
    <Tiptap
      controller={tiptap}
      aria-label={m.calls_panel_chat_composer_label({ noun: callNoun() })}
      class="max-h-40 overflow-y-auto overscroll-none text-sm"
      fuckYourPadding
      disableDragHandle
    />

    <div class="flex items-center justify-end gap-1">
      <CallEmojiPicker {viewer} surface="composer" {teamId} onPick={insertPick}>
        {#snippet trigger(props)}
          <Button
            {...props}
            variant="ghost"
            size="icon"
            aria-label={m.common_actions_insert_emoji()}
            class="size-8 rounded-full text-muted-foreground hover:bg-muted hover:text-foreground md:size-6"
          >
            <SmilePlus />
          </Button>
        {/snippet}
      </CallEmojiPicker>

      <ReplySendButton onSend={send} readyToSend={ready.current && !disabled} {sendsOnEnter} />
    </div>
  </div>
</div>
