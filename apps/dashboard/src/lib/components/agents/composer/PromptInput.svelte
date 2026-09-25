<script lang="ts">
  import type { ConversationCore } from "$lib/components/agents/conversation";
  import type { ComposerSend } from "$lib/components/agents/hooks";
  import { m } from "@reintersect/copy/messages";
  import { createTiptap, getDocStatus, trimJsonContent } from "@reintersect/tiptap-svelte";
  import { KeyboardInset } from "@reintersect/ui";
  import { watch } from "runed";
  import { onMount } from "svelte";
  import QueuePanel from "$lib/components/agents/queue/QueuePanel.svelte";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { MentionShareGate, useMentionShareGate } from "$lib/components/mentionShareGate";
  import TypersWrapper from "$lib/components/TypersWrapper.svelte";
  import { stashLocalEditorDraft, useLocalEditorDraft, useTyping } from "$lib/hooks";
  import { pastedTextFileName } from "./attachmentNames";
  import BottomAccessories from "./BottomAccessories.svelte";
  import { createComposerAttachments } from "./composerAttachments.svelte";
  import { plainTextDoc, plainTextParagraph } from "./plainTextDoc";
  import { createAgentSlashCommands } from "./slashCommands";

  const UNZOOMED_SCALE_TOLERANCE = 1.01;
  const LONG_TEXT_ATTACHMENT_MIN_CHARS = 20_000;

  type AttachmentSendOptions = NonNullable<Parameters<ComposerSend["send"]>[1]>;

  interface Props {
    core: ConversationCore;
    bottomInset?: number;
  }

  let { core, bottomInset = $bindable(0) }: Props = $props();

  const auth = useAuthContext();

  const conversationId = $derived(core.conversationId);
  const conversationReady = $derived(conversationId === undefined || core.conversationReady);
  const attachments = createComposerAttachments(() => conversationId ?? core.session.chat.id);

  const typing = useTyping(() =>
    conversationId && (core.conversationConfirmed || core.conversationReady)
      ? { kind: "agentConversation", conversationId }
      : null,
  );

  const tiptap = createTiptap({
    type: "agentPrompt",
    placeholder: m.common_forms_ask_anything_placeholder(),
    editorClass:
      "min-h-[44px] max-h-[min(40dvh,20rem)] overflow-y-auto overscroll-contain px-4 pt-3 pb-2",
    onSend: () => handleSubmit(),
    onModSend: () => {
      if (!core.composerSend.canSteer) return false;

      handleSteerSubmit();
      return true;
    },
    onContentChangeSync: () => {
      if (tiptap.isFocused) typing.startTyping();
    },
    onPaste: (event) => addClipboardAttachments(event),
    slashCommands: createAgentSlashCommands({
      compact: () => void core.composerSend.compact(),
      canCompact: () => core.composerSend.canCompact,
    }),
  });
  useLocalEditorDraft({
    scope: "agentPrompt",
    id: () => conversationId ?? core.session.chat.id,
    controller: tiptap,
  });

  const fillComposer = (text: string) => {
    const current = tiptap.getJSON();
    const appended = {
      ...current,
      content: [...(current.content ?? []), plainTextParagraph(text)],
    };

    tiptap.setContent(tiptap.isBlank ? plainTextDoc(text) : appended);
    tiptap.focus("end");
  };

  $effect(() => core.registerComposerFiller(fillComposer));

  const disablePromptSubmit = $derived(
    !(
      conversationReady &&
      core.modelId &&
      core.modelVendor &&
      attachments.isReady &&
      core.composerSend.canSend
    ),
  );

  let keyboardInset = $state(0);
  const keyboard = new KeyboardInset();
  let dragDepth = $state(0);

  const dropActive = $derived(dragDepth > 0);

  const updateKeyboardInset = () => {
    if (!visualViewport || visualViewport.scale > UNZOOMED_SCALE_TOLERANCE) {
      keyboardInset = 0;
      return;
    }

    const { height, offsetTop } = visualViewport;
    keyboardInset = Math.max(0, innerHeight - height - offsetTop);
  };

  onMount(() => {
    updateKeyboardInset();

    const keyboardInsetListeners = new AbortController();
    visualViewport?.addEventListener("resize", updateKeyboardInset, {
      signal: keyboardInsetListeners.signal,
    });
    visualViewport?.addEventListener("scroll", updateKeyboardInset, {
      signal: keyboardInsetListeners.signal,
    });

    return () => {
      keyboardInsetListeners.abort();
    };
  });

  const submitWith = async (
    send: (
      content: ReturnType<typeof trimJsonContent>,
      attachmentOptions?: AttachmentSendOptions,
    ) => Promise<string>,
  ) => {
    if (!(getDocStatus(tiptap.editor.state.doc).ready || attachments.hasAttachments)) return;
    if (!attachments.isReady) return;

    const content = trimJsonContent(tiptap.getJSON());
    const draftId = conversationId ?? core.session.chat.id;
    const draft = attachments.hasAttachments ? attachments.take() : undefined;

    tiptap.clear();
    typing.stopTyping();

    const outcome = await send(
      content,
      draft && {
        userMessageId: draft.userMessageId,
        attachmentIds: draft.items.flatMap((item) => (item.id === undefined ? [] : [item.id])),
      },
    );

    if (outcome !== "rejected") return;

    const sameConversation = (conversationId ?? core.session.chat.id) === draftId;

    if (draft !== undefined) {
      if (sameConversation) attachments.putBack(draft);
      else attachments.release(draft);
    }
    if (sameConversation) {
      if (tiptap.isBlank) tiptap.setContent(content);
      return;
    }

    stashLocalEditorDraft({
      scope: "agentPrompt",
      orgId: auth.orgId,
      memberId: auth.memberId,
      id: draftId,
      content,
    });
  };

  const shareGate = useMentionShareGate({
    audience: () => {
      const conversation = core.convo.current;
      if (!conversation) return;

      return {
        kind: "conversation",
        memberIds: [
          conversation.memberId,
          ...(conversation.sharedWithMembers ?? []).map(({ memberId }) => memberId),
        ],
        teamIds: (conversation.sharedWithCircles ?? []).map(({ teamId }) => teamId),
        name: m.agents_composer_mention_audience_everyone(),
      };
    },
    surface: "agent",
  });

  let submitOnceReady = $state(false);

  const handleSubmit = () => {
    if (!conversationReady) {
      submitOnceReady = true;
      return;
    }

    if (disablePromptSubmit) return;
    if (!core.composerSend.canSend) return;

    shareGate.guard(tiptap.getJSON(), () => void submitWith(core.composerSend.send));
  };

  watch(
    () => conversationReady,
    (ready) => {
      if (!(ready && submitOnceReady)) return;

      submitOnceReady = false;
      handleSubmit();
    },
  );

  const handleSteerSubmit = () => {
    if (disablePromptSubmit) return;
    if (!core.composerSend.canSteer) return;

    shareGate.guard(tiptap.getJSON(), () => void submitWith(core.composerSend.steer));
  };

  const addClipboardAttachments = (event: ClipboardEvent) => {
    const files = [...(event.clipboardData?.files ?? [])];
    if (files.length > 0) {
      attachments.add(files, "clipboard");
      return true;
    }

    const text = event.clipboardData?.getData("text/plain") ?? "";
    if (text.length < LONG_TEXT_ATTACHMENT_MIN_CHARS) return false;

    attachments.add([new File([text], pastedTextFileName(), { type: "text/plain" })], "long_text");
    return true;
  };

  const dragsFiles = (event: DragEvent) => event.dataTransfer?.types.includes("Files") === true;

  const trackDragEnter = (event: DragEvent) => {
    if (dragsFiles(event)) dragDepth += 1;
  };

  const trackDragLeave = (event: DragEvent) => {
    if (dragsFiles(event)) dragDepth = Math.max(0, dragDepth - 1);
  };

  const addDroppedAttachments = (event: DragEvent) => {
    dragDepth = 0;

    const files = [...(event.dataTransfer?.files ?? [])];
    if (files.length === 0) return;
    event.preventDefault();
    attachments.add(files, "drop");
  };
</script>

<section
  aria-label={m.common_a11y_message_composer()}
  bind:clientHeight={bottomInset}
  class="bg-transparent z-10 shrink-0 px-3 pb-[max(0.75rem,var(--agent-safe-bottom))] md:px-5 md:pb-[max(1.25rem,var(--agent-safe-bottom))] absolute bottom-0 left-0 right-0 w-full"
  style:--agent-safe-bottom={keyboard.scrollPadding > 0 ? "0px" : "env(safe-area-inset-bottom, 0px)"}
  style:bottom="{keyboardInset}px"
  ondragenter={trackDragEnter}
  ondragleave={trackDragLeave}
  ondragover={(event) => event.preventDefault()}
  ondrop={addDroppedAttachments}
>
  <div class="mx-auto max-w-3xl">
    <MentionShareGate gate={shareGate} />

    <QueuePanel {core} />

    <TypersWrapper
      typers={typing.activeTypers}
      containerClass="border-muted-foreground/10 bg-muted/30 mx-6 first:rounded-t-2xl border border-b-0 px-3 py-1.5 backdrop-blur-lg"
    />

    <BottomAccessories
      {core}
      {tiptap}
      {attachments}
      {dropActive}
      onSubmit={() => handleSubmit()}
      {disablePromptSubmit}
    />
  </div>
</section>
