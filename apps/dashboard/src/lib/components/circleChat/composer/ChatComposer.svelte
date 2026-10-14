<script lang="ts">
  import type { SendSurface } from "@reintersect/tiptap-svelte";
  import type { JSONContent } from "@tiptap/core";
  import type { Snippet } from "svelte";
  import type { ReplyWithContent } from "$lib/components/circleChat/quotes/types";
  import type { InlineReplyTarget } from "$lib/components/circleChat/types";
  import type { EmojiPick } from "$lib/customEmoji";
  import type { KlipyGif } from "$lib/gifs/types";
  import type { LocalEditorDraftScope } from "$lib/hooks/useLocalEditorDraft.svelte";
  import type { ReintersectMentionOptions } from "$lib/mentions/reintersectMention.svelte";
  import { m } from "@reintersect/copy/messages";
  import { createTiptap, getDocStatus, slashMenuBlocks, Tiptap } from "@reintersect/tiptap-svelte";
  import { cn, IsPhone, ScrollArea } from "@reintersect/ui";
  import { createHotkeyAttachment } from "@tanstack/svelte-hotkeys";
  import { watch } from "runed";
  import { untrack } from "svelte";
  import { analytics } from "$lib/analytics";
  import { useChatInteraction } from "$lib/components/circleChat/chat/chatInteraction.svelte";
  import { shouldAutofocusComposer } from "$lib/composerAutofocus";
  import { composerEscape } from "$lib/composerEscape";
  import { insertPickedEmoji } from "$lib/customEmoji";
  import { useLocalEditorDraft, useTyping } from "$lib/hooks";
  import {
    provideReintersectMention,
    sealMentionPinnedItems,
  } from "$lib/mentions/reintersectMention.svelte";
  import { useSendKeyPreferences } from "$lib/preferences";
  import { testIdProps } from "$lib/utils";
  import ChatAttachmentRail from "./ChatAttachmentRail.svelte";
  import ChatComposerActions from "./ChatComposerActions.svelte";
  import ChatReplyChip from "./ChatReplyChip.svelte";
  import { createChatComposerAttachments } from "./chatComposerAttachments.svelte";
  import { useChatComposerSend } from "./chatComposerSend";
  import { gifMessageContent } from "./chatMessageContent";
  import { focusAfterClosingDialog } from "./composerFocus";
  import {
    COMPOSER_EDITOR_CLASS,
    COMPOSER_FOCUSED_CLASS,
    COMPOSER_FOOTER_CLASS,
    COMPOSER_SCROLL_CLASS,
    COMPOSER_SECTION_CLASS,
    COMPOSER_SHELL_CLASS,
    COMPOSER_SURFACE_CLASS,
  } from "./composerSurface";
  import { createFileDrop } from "./fileDrop.svelte";

  interface Props {
    placeholder: () => string;
    draftScope: LocalEditorDraftScope;
    draftId: () => string;
    sendSurface: SendSurface;
    reintersect: ReintersectMentionOptions;
    polls?: boolean;
    quotes?: boolean;
    replyTarget?: InlineReplyTarget | null;
    onclearreply?: () => void;
    oneditlast?: () => boolean;
    bindInsert?: (insert: ReplyWithContent) => () => void;
    autofocus?: boolean;
    guard?: (content: JSONContent, proceed: () => void) => void;
    footer?: Snippet;
  }

  const {
    placeholder,
    draftScope,
    draftId,
    sendSurface,
    reintersect,
    polls = false,
    quotes = false,
    replyTarget = null,
    onclearreply,
    oneditlast,
    bindInsert,
    autofocus = shouldAutofocusComposer(),
    guard = (_content, proceed) => proceed(),
    footer,
  }: Props = $props();

  const isPhone = new IsPhone();
  const sendKeys = useSendKeyPreferences();
  const { surface } = useChatInteraction();
  const typing = useTyping(() => surface.typingScope);
  const attachments = createChatComposerAttachments();

  surface.provideMentions();
  const reintersectMention = provideReintersectMention(untrack(() => reintersect));

  let fileInput = $state<HTMLInputElement | null>(null);
  const fileDrop = createFileDrop((files) => attachments.add(files));

  const clearReplyOnEscape = () => {
    if (replyTarget === null) return false;

    onclearreply?.();

    return true;
  };

  const tiptap = createTiptap({
    type: "messages",
    sendSurface: untrack(() => sendSurface),
    slashCommands: slashMenuBlocks,
    tables: true,
    polls: untrack(() => polls),
    quotes: untrack(() => quotes),
    placeholder: () => placeholder(),
    editorLabel: untrack(() => placeholder()),
    editorClass: COMPOSER_EDITOR_CLASS,
    autofocus: untrack(() => autofocus),
    extensions: [composerEscape(clearReplyOnEscape)],
    onSend: () => handleSend(),
    onPaste: (event) => attachments.addClipboard(event.clipboardData),
    onContentChangeSync: () => {
      if (!tiptap.isFocused) return;
      if (getDocStatus(tiptap.editor.state.doc).isEmpty) typing.stopTyping();
      else typing.startTyping();
    },
  });
  sealMentionPinnedItems();
  useLocalEditorDraft({
    scope: untrack(() => draftScope),
    id: () => draftId(),
    teamId: () => surface.reactionTeamId,
    controller: tiptap,
  });

  const docStatus = tiptap.derived((editor) => getDocStatus(editor.state.doc));
  const inMultilineBlock = tiptap.derived(
    (editor) =>
      editor.isActive("codeBlock") ||
      editor.isActive("tableCell") ||
      editor.isActive("tableHeader"),
  );
  const blockHint = $derived(
    tiptap.isFocused && inMultilineBlock.current && sendKeys.sendsOnEnter(sendSurface),
  );

  const focusEditor = () => {
    if (tiptap.isAttached) tiptap.focus("end");
  };

  export const focus = () => focusAfterClosingDialog(focusEditor);

  const refocusOffPhone = () => {
    if (!isPhone.current) focusEditor();
  };

  $effect(() =>
    bindInsert?.((content) => {
      tiptap.editor
        .chain()
        .focus("end")
        .insertContent([...content])
        .scrollIntoView()
        .run();
    }),
  );

  watch(
    () => replyTarget?.messageId,
    (messageId) => {
      if (messageId) focusEditor();
    },
    { lazy: true },
  );

  const sender = useChatComposerSend({
    target: () => ({ replyTarget }),
    tiptap,
    attachments,
    onDispatched: () => onclearreply?.(),
  });
  const readyToSend = $derived(sender.canSend(docStatus.current));

  const handleSend = () => {
    if (!sender.canSend()) return;

    guard(tiptap.getJSON(), () => {
      if (sender.sendDraft()) typing.stopTyping();
    });
  };

  const sendGif = (gif: KlipyGif) => {
    sender.sendContent(gifMessageContent(gif));
    analytics.capture("gif_inserted", { provider: "klipy" });
    refocusOffPhone();

    return true;
  };

  const insertEmoji = (pick: EmojiPick) => insertPickedEmoji(tiptap.editor, pick);

  const addPickedFiles = (event: Event & { currentTarget: HTMLInputElement }) => {
    const input = event.currentTarget;

    attachments.add([...(input.files ?? [])]);
    input.value = "";
    refocusOffPhone();
  };

  const editLastHotkey = createHotkeyAttachment(
    "ArrowUp",
    (event) => {
      if (!(tiptap.isBlank && !attachments.hasAttachments && oneditlast?.())) return;

      event.preventDefault();
      event.stopPropagation();
    },
    { ignoreInputs: false, preventDefault: false, stopPropagation: false },
  );
</script>

<section
  aria-label={m.common_a11y_message_composer()}
  class={COMPOSER_SECTION_CLASS}
  data-chat-composer=""
  data-reintersect-mention={reintersectMention.availability}
  ondragenter={fileDrop.enter}
  ondragleave={fileDrop.leave}
  ondragover={fileDrop.over}
  ondropcapture={fileDrop.drop}
>
  <ChatReplyChip target={replyTarget} onclear={() => onclearreply?.()} />
  <div
    {...testIdProps("chatComposerSurface")}
    class={cn(
      COMPOSER_SHELL_CLASS,
      COMPOSER_SURFACE_CLASS,
      tiptap.isFocused && COMPOSER_FOCUSED_CLASS,
      fileDrop.active && "border-dashed border-muted-foreground/40",
    )}
  >
    <ChatAttachmentRail {attachments} dropActive={fileDrop.active} />

    <ScrollArea.Root type="auto" class={COMPOSER_SCROLL_CLASS}>
      <div {@attach editLastHotkey}>
        <Tiptap controller={tiptap} fuckYourPadding />
      </div>
    </ScrollArea.Root>

    <ChatComposerActions
      teamId={surface.reactionTeamId}
      {readyToSend}
      {blockHint}
      onAttach={() => fileInput?.click()}
      onPickEmoji={insertEmoji}
      onPickGif={sendGif}
      onSend={handleSend}
    />
  </div>
  {#if footer}
    <div class={COMPOSER_FOOTER_CLASS}>{@render footer()}</div>
  {/if}
  <input
    bind:this={fileInput}
    type="file"
    multiple
    class="sr-only"
    tabindex="-1"
    aria-hidden="true"
    onchange={addPickedFiles}
  >
</section>
