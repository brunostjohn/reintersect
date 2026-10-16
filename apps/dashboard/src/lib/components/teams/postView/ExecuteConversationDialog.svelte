<script lang="ts">
  import type { ConversationType } from "@reintersect/database/browser";
  import type { ModelProviderSchema, ReasoningEffort } from "@reintersect/effect/schema";
  import type { ExecuteSource } from "$lib/analytics/types";
  import type { AgentModelSelection } from "$lib/preferences/agentModel.svelte";
  import X from "@lucide/svelte/icons/x";
  import { m } from "@reintersect/copy/messages";
  import { conversationTypeAllowsProvider } from "@reintersect/effect/schema";
  import { createTiptap, getDocStatus, Tiptap, trimJsonContent } from "@reintersect/tiptap-svelte";
  import { Button, Dialog, Separator } from "@reintersect/ui";
  import AgentPicker from "$lib/components/agents/composer/AgentPicker.svelte";
  import ModelSelector from "$lib/components/agents/composer/ModelSelector.svelte";
  import NoModelProvider from "$lib/components/agents/composer/NoModelProvider.svelte";
  import { useModelProviderGate } from "$lib/components/agents/hooks";
  import { useCircleWritable } from "$lib/components/connect/circleWritable.svelte";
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
  }

  let { open = $bindable(), postId, teamId, circle, focusReplyId, source }: Props = $props();

  const agentNoun = useAgentNoun();
  const executePost = useExecutePost();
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
    placeholder: m.circles_execute_note_placeholder(),
    autofocus: true,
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
    });

    if (!started) {
      submitting = false;
      return;
    }

    tiptap.clear();
    open = false;
  };

  const handleKeydown = (event: KeyboardEvent) => {
    if (!((event.metaKey || event.ctrlKey) && event.key === "Enter")) return;

    event.preventDefault();
    if (event.repeat) return;

    void handleExecute();
  };
</script>

<Dialog.Root bind:open={() => open && circleWritable.current, (next) => (open = next)}>
  <Dialog.Content
    hideClose
    class="w-[min(calc(100vw-2rem),40rem)] max-w-none gap-4 p-5 sm:rounded-xl"
    onkeydown={handleKeydown}
  >
    <Dialog.Header class="space-y-1.5 pr-8">
      <Dialog.Title class="text-base">
        {focusReplyId === undefined
          ? m.circles_execute_title()
          : m.circles_execute_reply_title()}
      </Dialog.Title>
      <Dialog.Description class="text-sm">
        {#if focusReplyId === undefined}
          {m.circles_execute_description({ nounIndefinite: agentNoun.indefinite })}
        {:else}
          {m.circles_execute_reply_description({ nounIndefinite: agentNoun.indefinite })}
        {/if}
        {#if circle}
          {m.circles_execute_follow_along({ emoji: circle.emoji ?? "", name: circle.name })}
        {/if}
      </Dialog.Description>
    </Dialog.Header>
    <Dialog.Close
      class="absolute right-3 top-3 inline-flex size-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      aria-label={m.common_actions_close()}
      disabled={submitting}
    >
      <X class="size-4" />
    </Dialog.Close>
    {#if gate.blockedBy}
      <NoModelProvider
        reason={gate.blockedBy}
        staleProviders={gate.staleProviders}
        requiredProvider={model?.provider ?? null}
        {agent}
        onModelChange={handleModelChange}
      />
    {:else}
      <div class="space-y-1.5">
        <Tiptap
          controller={tiptap}
          aria-label={m.circles_execute_note_placeholder()}
          class="max-h-[40vh] w-full min-w-0 overflow-y-auto overscroll-none rounded-lg border border-input px-3 py-2"
          fuckYourPadding
        />
        <p class="text-xs text-muted-foreground">
          {m.circles_execute_note_hint()}
        </p>
      </div>
    {/if}
    <Dialog.Footer class="@container gap-2 sm:justify-between">
      <div class="flex min-w-0 items-center gap-2">
        {#if agentHarnessesFlag.flagValue}
          <AgentPicker selected={agent} onChange={(kind) => (chosenAgent = kind)} />
          <Separator orientation="vertical" class="h-4 shrink-0" />
        {/if}
        <div class="flex min-w-0 items-center gap-1" {...testIdProps("executeModelSelector")}>
          <ModelSelector onModelChange={handleModelChange} {agent} />
        </div>
      </div>
      <div class="flex items-center gap-2">
        <Button variant="ghost" onclick={() => (open = false)} disabled={submitting}
          >{m.common_actions_cancel()}</Button
        >
        <Button
          class="bg-brand-600 text-white hover:bg-brand-700"
          onclick={handleExecute}
          disabled={submitting || model === undefined || gate.blocked}
          {...testIdProps("executeConversationSubmit")}
        >
          {m.circles_execute_action()}
        </Button>
      </div>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
