<script lang="ts">
  import type { Chat } from "@ai-sdk/svelte";
  import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
  import type { ModelProviderSchema, ReasoningEffort } from "@reintersect/effect/schema";
  import type { TiptapController } from "@reintersect/tiptap-svelte";
  import type { GenerationControlState } from "$lib/components/agents/useGenerationControl.svelte";
  import ArrowUpIcon from "@lucide/svelte/icons/arrow-up";
  import LoaderCircleIcon from "@lucide/svelte/icons/loader-circle";
  import SquareIcon from "@lucide/svelte/icons/square";
  import { Tiptap } from "@reintersect/tiptap-svelte";
  import { Button } from "@reintersect/ui";
  import ClientToolResolver from "$lib/components/agents/clientTools/ClientToolResolver.svelte";
  import { getComposerAction } from "$lib/components/agents/composerAction";
  import ModelSelector from "$lib/components/agents/ModelSelector.svelte";
  import NoModelProvider from "$lib/components/agents/NoModelProvider.svelte";
  import { useClientTools } from "$lib/components/agents/useClientTools.svelte";
  import { useModelProviderGate } from "$lib/components/agents/useModelProviderGate.svelte";

  interface Props {
    generation: GenerationControlState;
    tiptap: TiptapController;
    onSubmit?: () => void;
    onModelChange?: (
      modelId: string,
      modelVendor: (typeof ModelProviderSchema)["Type"],
      modelReasoningEffort: ReasoningEffort | undefined,
    ) => void;
    chatId?: string;
    disablePromptSubmit?: boolean;
    chat: Chat<AgentUIMessage>;
    messagesFromZero: AgentUIMessage[];
    modelVendor?: (typeof ModelProviderSchema)["Type"] | null;
    runningTriggeredByOther?: boolean;
    isShared?: boolean;
    turnStartedByMe?: boolean;
  }

  const {
    generation,
    tiptap,
    onSubmit = () => {},
    onModelChange = () => {},
    chatId,
    disablePromptSubmit = false,
    chat,
    messagesFromZero,
    modelVendor = null,
    runningTriggeredByOther = false,
    isShared = false,
    turnStartedByMe = true,
  }: Props = $props();

  const clientTools = useClientTools(() => ({
    chat,
    messagesFromZero,
    isGenerating: generation.isGenerating,
  }));

  const modelProviders = useModelProviderGate(() => ({ requiredProvider: modelVendor }));

  let editorReady = $state(false);

  $effect(() => {
    const frames: number[] = [];
    frames.push(
      requestAnimationFrame(() => frames.push(requestAnimationFrame(() => (editorReady = true)))),
    );

    return () => {
      for (const frame of frames) cancelAnimationFrame(frame);
    };
  });

  const focusComposer = () => {
    if (window.matchMedia("(pointer: fine)").matches) tiptap.focus();
  };

  $effect(() => {
    if (tiptap.isAttached) focusComposer();
  });

  const action = $derived(
    getComposerAction({
      isGenerating: generation.isGenerating,
      isStopping: generation.isStopping,
      hasPrompt: !tiptap.isBlank,
      runningTriggeredByOther,
    }),
  );

  const handleSubmit = () => {
    onSubmit();
    focusComposer();
  };

  const focusPromptFromChrome = (event: PointerEvent) => {
    if (event.button !== 0) return;
    if (!(event.target instanceof HTMLElement)) return;
    if (event.target.closest("button, a, input, select, [contenteditable]")) return;

    event.preventDefault();
    tiptap.focus("end");
  };

  const handleAction = () => {
    if (action === "stop") return void generation.stop();

    handleSubmit();
  };
</script>

{#if modelProviders.blockedBy}
  <NoModelProvider
    reason={modelProviders.blockedBy}
    staleProviders={modelProviders.staleProviders}
    requiredProvider={modelVendor}
    {chatId}
    {onModelChange}
    {isShared}
  />
{:else if clientTools.promptBlocked}
  <ClientToolResolver {clientTools} {chatId} startedByMe={turnStartedByMe} />
{:else}
  <div
    class="border-input bg-popover cursor-text relative z-10 w-full rounded-3xl border p-0 shadow-xs bg-opacity-50 backdrop-blur-xl dark:backdrop-brightness-50 backdrop-saturate-150 border-opacity-75"
  >
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div class="flex flex-col pt-1" onpointerdown={focusPromptFromChrome}>
      {#if editorReady}
        <Tiptap
          controller={tiptap}
          class="text-base leading-[1.3]"
          compactProse
          disableDragHandle
        />
      {:else}
        <div aria-hidden="true" class="min-h-[44px] px-4 pt-3 pb-2 text-base leading-[1.3]">
          <p class="text-muted-foreground">Ask anything</p>
        </div>
      {/if}
      <div class="mt-5 flex w-full items-center justify-between gap-2 px-3 pb-3">
        <div class="flex min-w-0 items-center gap-2 ml-auto">
          <ModelSelector {onModelChange} {chatId} />

          <Button
            size="icon"
            aria-label={action === "send" ? "Send message" : "Stop generating"}
            disabled={action === "stopping" ||
              (action === "send" && (tiptap.isBlank || disablePromptSubmit))}
            onclick={handleAction}
            class="size-9 shrink-0 rounded-full"
          >
            {#if action === "stopping"}
              <LoaderCircleIcon class="h-[18px] w-[18px] animate-spin" />
            {:else if action === "stop"}
              <SquareIcon class="h-[18px] w-[18px] fill-current" />
            {:else}
              <ArrowUpIcon class="h-[18px] w-[18px]" />
            {/if}
          </Button>
        </div>
      </div>
    </div>
  </div>
{/if}
