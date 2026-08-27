<script lang="ts">
  import type { Chat } from "@ai-sdk/svelte";
  import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
  import type { ModelProviderSchema, ReasoningEffort } from "@reintersect/effect/schema";
  import type { ComposerSend } from "$lib/components/agents/useComposerSend.svelte";
  import type { GenerationControlState } from "$lib/components/agents/useGenerationControl.svelte";
  import { createTiptap, getDocStatus, trimJsonContent } from "@reintersect/tiptap-svelte";
  import { onMount } from "svelte";
  import TypersWrapper from "$lib/components/TypersWrapper.svelte";
  import { useLocalEditorDraft, useTyping } from "$lib/hooks";
  import BottomAccessories from "./BottomAccessories.svelte";

  const UNZOOMED_SCALE_TOLERANCE = 1.01;

  interface Props {
    generation: GenerationControlState;
    onModelChange?: (
      modelId: string,
      modelVendor: (typeof ModelProviderSchema)["Type"],
      modelReasoningEffort: ReasoningEffort | undefined,
    ) => void;
    chatId?: string;
    composerSend: ComposerSend;
    chat: Chat<AgentUIMessage>;
    messagesFromZero: AgentUIMessage[];
    modelId: string | null | undefined;
    modelVendor: (typeof ModelProviderSchema)["Type"] | null | undefined;
    runningTriggeredByOther?: boolean;
    isShared?: boolean;
    turnStartedByMe?: boolean;
    conversationReady?: boolean;
    bottomInset?: number;
  }

  let {
    generation,
    onModelChange = () => {},
    chatId,
    composerSend,
    chat,
    messagesFromZero,
    modelId,
    modelVendor,
    runningTriggeredByOther = false,
    isShared = false,
    turnStartedByMe = true,
    conversationReady = true,
    bottomInset = $bindable(0),
  }: Props = $props();

  const typing = useTyping(() =>
    chatId && conversationReady ? { kind: "agentConversation", conversationId: chatId } : null,
  );

  const tiptap = createTiptap({
    type: "agentPrompt",
    placeholder: "Ask anything",
    editorClass: "min-h-[44px] px-4 pt-3 pb-2",
    onSend: () => void handleSubmit(),
    onContentChangeSync: () => {
      if (tiptap.isFocused) typing.startTyping();
    },
  });
  useLocalEditorDraft({ scope: "agentPrompt", id: () => chatId ?? chat.id, controller: tiptap });

  const disablePromptSubmit = $derived(!(conversationReady && modelId && modelVendor));

  let keyboardInset = $state(0);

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

  const handleSubmit = async () => {
    if (disablePromptSubmit) return;
    if (!composerSend.canSend) return;
    if (!getDocStatus(tiptap.editor.state.doc).ready) return;

    const content = trimJsonContent(tiptap.getJSON());
    const draftId = chatId ?? chat.id;

    tiptap.clear();
    typing.stopTyping();

    const outcome = await composerSend.send(content);

    if (outcome !== "rejected") return;
    if ((chatId ?? chat.id) !== draftId || !tiptap.isBlank) return;

    tiptap.setContent(content);
  };
</script>

<div
  bind:clientHeight={bottomInset}
  class="bg-transparent z-10 shrink-0 px-3 pb-3 md:px-5 md:pb-5 absolute bottom-0 left-0 right-0 w-full"
  style:bottom="{keyboardInset}px"
>
  <div class="mx-auto max-w-3xl">
    <TypersWrapper
      typers={typing.activeTypers}
      containerClass="border-muted-foreground/10 bg-muted/30 mx-auto w-[95%] rounded-t-2xl border border-b-0 px-3 py-1.5 backdrop-blur-lg"
    />

    <BottomAccessories
      {generation}
      {tiptap}
      onSubmit={() => void handleSubmit()}
      {onModelChange}
      {chatId}
      {disablePromptSubmit}
      {chat}
      {messagesFromZero}
      {modelVendor}
      {runningTriggeredByOther}
      {isShared}
      {turnStartedByMe}
    />
  </div>
</div>
