<script lang="ts">
  import type { ModelProviderSchema, ReasoningEffort } from "@reintersect/effect/schema";
  import type { ExecuteSource } from "$lib/analytics/types";
  import type { AgentModelSelection } from "$lib/preferences/agentModel.svelte";
  import X from "@lucide/svelte/icons/x";
  import { createTiptap, getDocStatus, Tiptap, trimJsonContent } from "@reintersect/tiptap-svelte";
  import { Button, Dialog } from "@reintersect/ui";
  import ModelSelector from "$lib/components/agents/composer/ModelSelector.svelte";
  import NoModelProvider from "$lib/components/agents/composer/NoModelProvider.svelte";
  import { useModelProviderGate } from "$lib/components/agents/hooks";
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

  let submitting = $state(false);
  let selection = $state<AgentModelSelection | undefined>();
  const gate = useModelProviderGate(() => ({ requiredProvider: selection?.provider ?? null }));

  const tiptap = createTiptap({
    type: "comments",
    placeholder: "Anything to add? (optional)",
    autofocus: true,
    allowUploads: false,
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
    if (submitting || selection === undefined || gate.blocked) return;

    submitting = true;
    const note = getDocStatus(tiptap.editor.state.doc).ready
      ? trimJsonContent(tiptap.getJSON())
      : undefined;
    const started = await executePost({
      postId,
      teamId,
      model: selection,
      note,
      focusReplyId,
      source,
      skippedDialog: false,
    });
    submitting = false;

    if (started) {
      tiptap.clear();
      open = false;
    }
  };

  const handleKeydown = (event: KeyboardEvent) => {
    if (!((event.metaKey || event.ctrlKey) && event.key === "Enter")) return;

    event.preventDefault();
    void handleExecute();
  };
</script>

<Dialog.Root bind:open>
  <Dialog.Content
    hideClose
    class="w-[min(calc(100vw-2rem),40rem)] max-w-none gap-4 p-5 sm:rounded-xl"
    onkeydown={handleKeydown}
  >
    <Dialog.Header class="space-y-1.5 pr-8">
      <Dialog.Title class="text-base">
        {focusReplyId === undefined ? "Execute this conversation?" : "Execute using this reply?"}
      </Dialog.Title>
      <Dialog.Description class="text-sm">
        {#if focusReplyId === undefined}
          Reintersect hands this to {agentNoun.indefinite}, which reads the conversation, works out
          what needs doing and does it, asking first if it's unclear.
        {:else}
          Reintersect hands this to {agentNoun.indefinite}, which reads the conversation for
          context, then does what that reply asks, asking first if it's unclear.
        {/if}
        {#if circle}
          Everyone in {circle.emoji ?? ""} {circle.name} can follow along and reply.
        {/if}
      </Dialog.Description>
    </Dialog.Header>
    <Dialog.Close
      class="absolute right-3 top-3 inline-flex size-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      aria-label="Close"
      disabled={submitting}
    >
      <X class="size-4" />
    </Dialog.Close>
    {#if gate.blockedBy}
      <NoModelProvider
        reason={gate.blockedBy}
        staleProviders={gate.staleProviders}
        requiredProvider={selection?.provider ?? null}
        onModelChange={handleModelChange}
      />
    {:else}
      <div class="space-y-1.5">
        <Tiptap
          controller={tiptap}
          aria-label="Anything to add? (optional)"
          class="max-h-[40vh] w-full min-w-0 overflow-y-auto rounded-lg border border-input px-3 py-2"
          fuckYourPadding
        />
        <p class="text-xs text-muted-foreground">
          Point it at what matters or set limits. Most conversations need nothing.
        </p>
      </div>
    {/if}
    <Dialog.Footer class="gap-2 sm:justify-between">
      <div class="flex min-w-0 items-center gap-1" {...testIdProps("executeModelSelector")}>
        <ModelSelector onModelChange={handleModelChange} />
      </div>
      <div class="flex items-center gap-2">
        <Button variant="ghost" onclick={() => (open = false)} disabled={submitting}>Cancel</Button>
        <Button
          class="bg-brand-600 text-white hover:bg-brand-700"
          onclick={handleExecute}
          disabled={submitting || selection === undefined || gate.blocked}
          {...testIdProps("executeConversationSubmit")}
        >
          Execute
        </Button>
      </div>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
