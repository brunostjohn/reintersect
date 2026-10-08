<script lang="ts">
  import type { ConversationType, ModelProvider } from "@reintersect/database/browser";
  import type { ModelDetails, ReasoningEffort } from "@reintersect/effect/schema";
  import type { ConversationCore } from "$lib/components/agents/conversation";
  import type { StoryConversation, StoryQueryState } from "./ComposerStoryProvider.svelte";
  import type { ComposerAttachments } from "./composerAttachments.svelte";
  import { AGENT_CAPABILITIES } from "@reintersect/effect/schema";
  import { createTiptap } from "@reintersect/tiptap-svelte";
  import { untrack } from "svelte";
  import BottomAccessories from "./BottomAccessories.svelte";
  import ComposerStoryProvider from "./ComposerStoryProvider.svelte";

  interface Props {
    locked?: boolean;
    agent?: ConversationType;
    shared?: boolean;
    providers?: StoryQueryState<readonly ModelProvider[]>;
    staleProviders?: readonly ModelProvider[];
    models?: readonly ModelDetails[] | "error";
    width?: "wide" | "narrow";
    autoShareCircleName?: string;
    keepPrivate?: boolean;
  }

  const {
    locked = false,
    agent = "reintersect",
    shared = false,
    providers,
    staleProviders,
    models,
    width = "wide",
    autoShareCircleName,
    keepPrivate = false,
  }: Props = $props();

  const LOCKED_MODELS: Record<ConversationType, StoryConversation> = {
    reintersect: {
      conversationType: "reintersect",
      modelId: "claude-opus-5-5",
      modelProvider: "AnthropicClaudeCode",
      reasoningEffort: "high",
    },
    claudeCode: {
      conversationType: "claudeCode",
      modelId: "claude-opus-5-5",
      modelProvider: "AnthropicClaudeCode",
      reasoningEffort: "xhigh",
    },
    codex: {
      conversationType: "codex",
      modelId: "gpt-5.6-sol",
      modelProvider: "OpenAICodex",
      reasoningEffort: "medium",
    },
  };

  let agentOverride = $state<ConversationType>(untrack(() => agent));
  let modelVendorOverride = $state<ModelProvider>();
  let keepsPrivate = $state(untrack(() => keepPrivate));

  const conversation = $derived(locked ? LOCKED_MODELS[agent] : undefined);
  const conversationType = $derived(conversation?.conversationType ?? agentOverride);

  const session = {
    chat: { messages: [], status: "ready" },
    setModelOverrides: (_modelId: string, provider: ModelProvider, _effort?: ReasoningEffort) => {
      modelVendorOverride = provider;
    },
    setAgentOverride: (kind: ConversationType) => {
      agentOverride = kind;
    },
  };

  const core = {
    get conversationId() {
      return locked ? "conversation-story" : undefined;
    },
    get conversationReady() {
      return locked;
    },
    get agentLocked() {
      return locked;
    },
    get conversationType() {
      return conversationType;
    },
    get capabilities() {
      return AGENT_CAPABILITIES[conversationType];
    },
    get modelVendor() {
      return modelVendorOverride ?? conversation?.modelProvider;
    },
    get isGuestConversation() {
      return shared;
    },
    runTriggeredByMe: true,
    canWrite: true,
    turns: { lastAssistantMessageId: undefined, isAwaitingUser: false, tailRows: [] },
    isCompacting: false,
    generation: { isGenerating: false, isStopping: false, stop: () => undefined },
    composerSend: { canSteer: false },
    draftSharing: {
      get circle() {
        return autoShareCircleName === undefined
          ? undefined
          : { name: autoShareCircleName, emoji: "🌍" };
      },
      get keepsPrivate() {
        return keepsPrivate;
      },
      toggle: () => {
        keepsPrivate = !keepsPrivate;
      },
    },
    session,
  } as unknown as ConversationCore;

  const attachments = {
    items: [],
    hasAttachments: false,
    isReady: true,
    add: () => undefined,
    remove: async () => undefined,
    retry: () => undefined,
  } as unknown as ComposerAttachments;

  const tiptap = createTiptap({
    type: "messages",
    placeholder: "Ask anything",
    editorClass: "min-h-[44px] px-4 pt-3 pb-2",
    disableDefaultExtensions: true,
    allowUploads: false,
  });
</script>

<ComposerStoryProvider {providers} {staleProviders} {models} {conversation}>
  <div class={width === "wide" ? "w-[44rem] max-w-full" : "w-[22rem] max-w-full"}>
    <BottomAccessories {core} {tiptap} {attachments} />
  </div>
</ComposerStoryProvider>
