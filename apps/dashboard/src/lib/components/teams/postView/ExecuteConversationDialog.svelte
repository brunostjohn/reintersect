<script lang="ts">
  import type { ConversationType } from "@reintersect/database/browser";
  import type { ModelProviderSchema, ReasoningEffort } from "@reintersect/effect/schema";
  import type { JSONContent } from "@tiptap/core";
  import type { ExecuteSource } from "$lib/analytics/types";
  import type { AgentModelSelection } from "$lib/preferences/agentModel.svelte";
  import X from "@lucide/svelte/icons/x";
  import { m } from "@reintersect/copy/messages";
  import { conversationTypeAllowsProvider } from "@reintersect/effect/schema";
  import { createTiptap, getDocStatus, trimJsonContent } from "@reintersect/tiptap-svelte";
  import { Button, ResponsiveDialog, Separator, useIsPhone } from "@reintersect/ui";
  import { String } from "effect";
  import { untrack } from "svelte";
  import AgentPicker from "$lib/components/agents/composer/AgentPicker.svelte";
  import ModelSelector from "$lib/components/agents/composer/ModelSelector.svelte";
  import NoModelProvider from "$lib/components/agents/composer/NoModelProvider.svelte";
  import { useModelProviderGate } from "$lib/components/agents/hooks";
  import { useCircleWritable } from "$lib/components/connect/circleWritable.svelte";
  import ActionInstructions from "$lib/components/teams/ActionInstructions.svelte";
  import { useAgentHarnessesFlag } from "$lib/hooks/useAgentHarnessesFlag.svelte";
  import { useExecutePost } from "$lib/hooks/useExecutePost.svelte";
  import { useAgentNoun } from "$lib/preferences";
  import { testIdProps } from "$lib/utils";

  interface Props {
    open: boolean;
    postId: string;
    teamId: string;
    circle: { emoji: string | null; name: string } | null;
    focusReplyId?: string;
    source: ExecuteSource;
    note?: JSONContent;
    failureMessage?: string;
  }

  let {
    open = $bindable(),
    postId,
    teamId,
    circle,
    focusReplyId,
    source,
    note: initialNote,
    failureMessage,
  }: Props = $props();

  const agentNoun = useAgentNoun();
  const executePost = useExecutePost();
  const isPhone = useIsPhone();
  const agentHarnessesFlag = useAgentHarnessesFlag();
  const circleWritable = useCircleWritable();

  let submitting = $state(false);
  let chosenAgent = $state<ConversationType>("reintersect");
  let selection = $state<AgentModelSelection | undefined>();

  const agent = $derived(agentHarnessesFlag.flagValue ? chosenAgent : "reintersect");
  const model = $derived(
    selection !== undefined && conversationTypeAllowsProvider(agent, selection.provider)
      ? selection
      : undefined,
  );
  const gate = useModelProviderGate(() => ({
    requiredProvider: model?.provider ?? null,
    lockedAgent: agent,
  }));

  const tiptap = createTiptap({
    type: "resolutionNote",
    editorLabel: m.circles_action_instructions_label(),
    placeholder: m.circles_execute_note_placeholder(),
    autofocus: false,
    content: untrack(() => initialNote),
    onSend: () => void handleExecute(),
  });

  const handleModelChange = (
    modelId: string,
    provider: (typeof ModelProviderSchema)["Type"],
    reasoningEffort: ReasoningEffort | undefined,
  ) => {
    selection = { modelId, provider, reasoningEffort };
  };

  const handleExecute = async () => {
    if (submitting || model === undefined || gate.blocked || !circleWritable.current) return;

    submitting = true;
    const note = getDocStatus(tiptap.editor.state.doc).ready
      ? trimJsonContent(tiptap.getJSON())
      : undefined;
    const started = await executePost({
      postId,
      teamId,
      agent,
      model,
      note,
      focusReplyId,
      source,
      skippedDialog: false,
      failureMessage,
    });

    if (!started) {
      submitting = false;
      return;
    }

    tiptap.clear();
    open = false;
  };

  const handleKeydown = (event: KeyboardEvent) => {
    if (!(open && circleWritable.current)) return;
    if (!((event.metaKey || event.ctrlKey) && event.key === "Enter")) return;

    event.preventDefault();
    if (event.repeat) return;

    void handleExecute();
  };
</script>

<svelte:window onkeydown={handleKeydown} />

<ResponsiveDialog.Root
  bind:open={() => open && circleWritable.current, (next) => (open = next)}
  drawerRepositionInputs={false}
>
  <ResponsiveDialog.Content
    dialogHideClose
    class="max-h-[92dvh] overflow-y-auto p-0"
    dialogClass="w-[min(calc(100vw-2rem),38rem)] max-w-none sm:rounded-xl"
  >
    <div class="flex min-w-0 flex-col gap-4 p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
      <ResponsiveDialog.Header
        class="space-y-1.5 p-0 text-left"
        drawerClass="space-y-0"
        dialogClass="pr-8"
      >
        <ResponsiveDialog.Title class="text-base">
          {focusReplyId === undefined
          ? m.circles_execute_title()
          : m.circles_execute_reply_title()}
        </ResponsiveDialog.Title>
        <ResponsiveDialog.Description class="text-sm">
          {#if focusReplyId === undefined}
            {m.circles_execute_description({ nounTitleIndefinite: String.capitalize(agentNoun.indefinite) })}
          {:else}
            {m.circles_execute_reply_description({ nounTitleIndefinite: String.capitalize(agentNoun.indefinite) })}
          {/if}
        </ResponsiveDialog.Description>
      </ResponsiveDialog.Header>
      {#if !isPhone.current}
        <Button
          variant="ghost"
          onclick={() => (open = false)}
          class="absolute right-3 top-3 inline-flex size-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-label={m.common_actions_close()}
          disabled={submitting}
        >
          <X class="size-4" />
        </Button>
      {/if}
      {#if circle}
        <p class="flex items-start gap-2 text-xs leading-relaxed text-muted-foreground">
          {#if circle.emoji}
            <span class="shrink-0 text-sm" aria-hidden="true">{circle.emoji}</span>
          {/if}
          <span>{m.circles_execute_follow_along({ name: circle.name })}</span>
        </p>
      {/if}
      <ActionInstructions controller={tiptap} />
      {#if gate.blockedBy}
        <NoModelProvider
          reason={gate.blockedBy}
          staleProviders={gate.staleProviders}
          requiredProvider={model?.provider ?? null}
          {agent}
          onModelChange={handleModelChange}
        />
      {/if}
      <ResponsiveDialog.Footer class="@container gap-2 p-0 sm:justify-between">
        <div class="flex min-w-0 flex-wrap items-center gap-1 text-muted-foreground">
          {#if agentHarnessesFlag.flagValue}
            <AgentPicker showChevron selected={agent} onChange={(kind) => (chosenAgent = kind)} />
            <Separator orientation="vertical" class="h-4 shrink-0" />
          {/if}
          <div class="flex min-w-0 items-center gap-1" {...testIdProps("executeModelSelector")}>
            <ModelSelector showChevron onModelChange={handleModelChange} {agent} />
          </div>
        </div>
        <div class="flex items-center gap-2" class:w-full={isPhone.current}>
          {#if !isPhone.current}
            <Button variant="ghost" onclick={() => (open = false)} disabled={submitting}
              >{m.common_actions_cancel()}</Button
            >
          {/if}
          <Button
            class={`min-h-11 bg-brand-600 text-white hover:bg-brand-700 ${isPhone.current ? "w-full" : ""}`}
            onclick={handleExecute}
            disabled={submitting || model === undefined || gate.blocked}
            {...testIdProps("executeConversationSubmit")}
          >
            {m.circles_execute_action()}
          </Button>
        </div>
      </ResponsiveDialog.Footer>
    </div>
  </ResponsiveDialog.Content>
</ResponsiveDialog.Root>
