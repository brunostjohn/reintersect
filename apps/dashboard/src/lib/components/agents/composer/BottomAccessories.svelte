<script lang="ts">
  import type { TiptapController } from "@reintersect/tiptap-svelte";
  import type { ConversationCore } from "$lib/components/agents/conversation";
  import type { ComposerAttachments } from "./composerAttachments.svelte";
  import ArrowUpIcon from "@lucide/svelte/icons/arrow-up";
  import ListPlusIcon from "@lucide/svelte/icons/list-plus";
  import LoaderCircleIcon from "@lucide/svelte/icons/loader-circle";
  import SquareIcon from "@lucide/svelte/icons/square";
  import { m } from "@reintersect/copy/messages";
  import { Tiptap } from "@reintersect/tiptap-svelte";
  import { Button, IsPhone, Separator } from "@reintersect/ui";
  import { createQuery, useQueryClient } from "@tanstack/svelte-query";
  import { untrack } from "svelte";
  import ClientToolResolver from "$lib/components/agents/clientTools/ClientToolResolver.svelte";
  import { useClientTools, useModelProviderGate } from "$lib/components/agents/hooks";
  import { useReviewComments } from "$lib/components/agents/panel/review";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { cmdOrCtrl } from "$lib/hooks/isMac.svelte";
  import { useAgentHarnessesFlag } from "$lib/hooks/useAgentHarnessesFlag.svelte";
  import { standardErrorHandler } from "$lib/utils";
  import AgentLabel from "./AgentLabel.svelte";
  import AgentPicker from "./AgentPicker.svelte";
  import AttachmentMenu from "./AttachmentMenu.svelte";
  import AttachmentRail from "./AttachmentRail.svelte";
  import AutoShareToggle from "./AutoShareToggle.svelte";
  import { agentControl } from "./agentKind";
  import { getComposerAction } from "./composerAction";
  import ModelSelector from "./ModelSelector.svelte";
  import { availableModelsQueryOptions, refreshAvailableModels } from "./modelQueries";
  import NoModelProvider from "./NoModelProvider.svelte";
  import RunSettingsMenu from "./RunSettingsMenu.svelte";

  const SEND_ACTION_LABELS = {
    send: m.common_actions_send_message(),
    queue: m.agents_composer_queue_message(),
    stop: m.agents_composer_stop_generating(),
    stopping: m.agents_composer_stop_generating(),
  } as const;
  const QUEUE_HINT = m.agents_composer_queue_hint({ modifier: cmdOrCtrl });
  const QUEUE_ONLY_HINT = m.agents_composer_queue_only_hint();

  interface Props {
    core: ConversationCore;
    tiptap: TiptapController;
    onSubmit?: () => void;
    disablePromptSubmit?: boolean;
    attachments: ComposerAttachments;
    dropActive?: boolean;
    autofocus?: boolean;
  }

  const {
    core,
    tiptap,
    attachments,
    dropActive = false,
    onSubmit = () => {},
    disablePromptSubmit = false,
    autofocus = true,
  }: Props = $props();

  const reviewComments = useReviewComments();

  const hasDraftAttachments = $derived(
    attachments.hasAttachments || (reviewComments?.items.length ?? 0) > 0,
  );
  const chatId = $derived(core.conversationId);
  const modelVendor = $derived(core.modelVendor);
  const agent = $derived(core.conversationType);
  const isShared = $derived(core.isGuestConversation);
  const turnStartedByMe = $derived(core.runTriggeredByMe);
  const canUseExistingConversation = $derived(chatId !== undefined && core.canWrite);
  const onModelChange = $derived(core.session.setModelOverrides);
  const lockedAgent = $derived(core.agentLocked ? agent : undefined);

  const clientTools = useClientTools(() => ({
    chat: core.session.chat,
    turns: core.turns,
    isGenerating: core.generation.isGenerating,
  }));

  const isPhone = new IsPhone();
  const auth = useAuthContext();
  const queryClient = useQueryClient();
  const availableModels = createQuery(() => ({
    ...availableModelsQueryOptions(auth.userId),
    refetchOnMount: "always",
  }));

  const modelProviders = useModelProviderGate(() => ({
    requiredProvider: modelVendor,
    lockedAgent,
  }));

  const agentHarnessesFlag = useAgentHarnessesFlag();
  const agentControlMode = $derived(
    agentControl({
      flagEnabled: agentHarnessesFlag.flagValue,
      locked: core.agentLocked,
      conversationId: chatId,
      conversationType: agent,
    }),
  );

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
    if (tiptap.isAttached && untrack(() => autofocus)) focusComposer();
  });

  const action = $derived(
    getComposerAction({
      isGenerating: core.generation.isGenerating,
      isStopping: core.generation.isStopping,
      isCompacting: core.isCompacting,
      hasPrompt: !tiptap.isBlank,
      hasAttachments: hasDraftAttachments,
    }),
  );

  const hasFailedUpload = $derived(attachments.items.some((item) => item.status === "failed"));
  const uploadsUnfinished = $derived(attachments.hasAttachments && !attachments.isReady);

  const sendTitle = $derived.by(() => {
    if (action === "stop" || action === "stopping") return undefined;
    if (hasFailedUpload) return m.agents_composer_failed_uploads_hint();
    if (uploadsUnfinished) return m.agents_composer_uploads_unfinished_hint();
    if (action === "queue") return core.composerSend.canSteer ? QUEUE_HINT : QUEUE_ONLY_HINT;

    return undefined;
  });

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
    if (action === "stop") return void core.generation.stop();

    handleSubmit();
  };
</script>

{#if !canUseExistingConversation && (modelProviders.loading || !(availableModels.isFetchedAfterMount || availableModels.isError))}
  <div
    class="flex min-h-28 items-center justify-center rounded-3xl border border-input bg-popover"
    role="status"
    aria-label={m.common_status_loading()}
  >
    <LoaderCircleIcon class="size-5 animate-spin text-muted-foreground" aria-hidden="true" />
  </div>
{:else if !canUseExistingConversation && availableModels.isError}
  <div
    class="flex min-h-28 items-center justify-center gap-3 rounded-3xl border border-input bg-popover p-4"
    role="alert"
  >
    <p class="text-sm text-muted-foreground">{m.agents_model_menu_unavailable()}</p>
    <Button
      variant="outline"
      size="sm"
      onclick={() => void refreshAvailableModels(queryClient, auth.userId).catch((error) => standardErrorHandler(m.agents_model_menu_unavailable(), error))}
      disabled={availableModels.isFetching}
    >
      {m.common_actions_try_again()}
    </Button>
  </div>
{:else if modelProviders.blockedBy}
  <NoModelProvider
    reason={modelProviders.blockedBy}
    staleProviders={modelProviders.staleProviders}
    requiredProvider={modelVendor}
    agent={lockedAgent}
    {chatId}
    {onModelChange}
    {isShared}
  />
{:else if clientTools.promptBlocked}
  <ClientToolResolver {clientTools} {chatId} startedByMe={turnStartedByMe} />
{:else}
  <div
    class={[
      "border-input bg-popover cursor-text relative z-10 w-full rounded-3xl border p-0 shadow-xs bg-opacity-50 backdrop-blur-xl dark:backdrop-brightness-50 backdrop-saturate-150 border-opacity-75 transition-[box-shadow] duration-150",
      dropActive && "ring-ring/40 ring-2 ring-inset",
    ]}
  >
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div class="flex flex-col pt-1" onpointerdown={focusPromptFromChrome}>
      <AttachmentRail
        {attachments}
        {dropActive}
        reviewComments={reviewComments?.items}
        onOpenReviewComment={reviewComments?.reveal}
        onRemoveReviewComment={reviewComments?.remove}
      />
      {#if editorReady}
        <Tiptap
          controller={tiptap}
          class="text-base leading-[1.3]"
          compactProse
          disableDragHandle
        />
      {:else}
        <div aria-hidden="true" class="min-h-[44px] px-4 pt-3 pb-2 text-base leading-[1.3]">
          <p class="text-muted-foreground">{m.common_forms_ask_anything_placeholder()}</p>
        </div>
      {/if}
      <div class="@container mt-5 flex w-full items-center justify-between gap-2 px-3 pb-3">
        <div class="flex shrink-0 items-center gap-1">
          <AttachmentMenu {attachments} />
          {#if core.draftSharing.circle}
            <AutoShareToggle
              circleName={core.draftSharing.circle.name}
              circleEmoji={core.draftSharing.circle.emoji}
              shared={!core.draftSharing.keepsPrivate}
              onToggle={core.draftSharing.toggle}
            />
          {/if}
        </div>
        <div class="ml-auto flex min-w-0 items-center gap-1 @xl:gap-2">
          {#if isPhone.current && agentControlMode === "picker"}
            <AgentPicker selected={agent} onChange={core.session.setAgentOverride}>
              {#snippet menu(agents)}
                <RunSettingsMenu {agent} {agents} {chatId} {onModelChange} />
              {/snippet}
            </AgentPicker>
          {:else if isPhone.current}
            <RunSettingsMenu {agent} {chatId} {onModelChange} />
          {:else}
            {#if agentControlMode === "picker"}
              <AgentPicker selected={agent} onChange={core.session.setAgentOverride} />
            {:else if agentControlMode === "label"}
              <AgentLabel {agent} />
            {/if}
            {#if agentControlMode !== "none"}
              <Separator orientation="vertical" class="hidden h-4 shrink-0 @xl:block" />
            {/if}
            <ModelSelector {onModelChange} {chatId} {agent} />
          {/if}

          <Button
            size="icon"
            aria-label={SEND_ACTION_LABELS[action]}
            title={sendTitle}
            disabled={action === "stopping" ||
              ((action === "send" || action === "queue") &&
                ((!hasDraftAttachments && tiptap.isBlank) || disablePromptSubmit))}
            onclick={handleAction}
            class="size-9 shrink-0 rounded-full"
          >
            {#if action === "stopping"}
              <LoaderCircleIcon class="h-[18px] w-[18px] animate-spin" />
            {:else if action === "stop"}
              <SquareIcon class="h-[18px] w-[18px] fill-current" />
            {:else if action === "queue"}
              <ListPlusIcon class="h-[18px] w-[18px]" />
            {:else}
              <ArrowUpIcon class="h-[18px] w-[18px]" />
            {/if}
          </Button>
        </div>
      </div>
    </div>
  </div>
{/if}
