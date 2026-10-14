<script lang="ts">
  import type { StoryZeroView } from "$lib/components/agents/storyZero";
  import type { AgentTranscript, HeaderSlots } from "./types";
  import { useQueryClient } from "@tanstack/svelte-query";
  import { Effect, Predicate } from "effect";
  import { onDestroy, untrack } from "svelte";
  import { availableModelsQueryKey } from "$lib/components/agents/composer/modelQueries";
  import PromptInput from "$lib/components/agents/composer/PromptInput.svelte";
  import AgentMessageList from "$lib/components/agents/conversation/AgentMessageList.svelte";
  import ConversationTopbar from "$lib/components/agents/conversation/ConversationTopbar.svelte";
  import PendingSendProvider from "$lib/components/agents/PendingSendProvider.svelte";
  import { COMPLETE, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { installFakeBackend } from "$lib/story/fakeBackend";
  import { Pace } from "$lib/story/fakeBackend/pace.svelte";
  import {
    LAB_AGENT_CONVERSATION_ID,
    LAB_AGENT_MODELS,
    LAB_MODEL_PROVIDERS,
    labAgentChat,
  } from "./agentChatFixtures";

  interface Props {
    transcript: AgentTranscript;
    title: string;
    autofocus: boolean;
    focusRequest: number;
    slots: HeaderSlots;
  }

  const { transcript, title, autofocus, focusRequest, slots }: Props = $props();

  const auth = useAuthContext();
  const queryClient = useQueryClient();
  const { events, conversation, core } = untrack(() =>
    labAgentChat({ transcript, title, viewerId: auth.memberId }),
  );

  const complete = (current: unknown): StoryZeroView => ({ current, details: COMPLETE });
  const VIEWS: Readonly<Record<string, (args: unknown) => StoryZeroView>> = {
    "ai.conversation": () => complete(conversation),
    "ai.conversationEvents": (args) =>
      complete(Predicate.isRecord(args) && args.dir === "forward" ? events : events.toReversed()),
    "ai.modelProviders": () => complete(LAB_MODEL_PROVIDERS),
    "posts.recent": () => complete([]),
    "circles.myCircles": () => complete([]),
    "orgs.orgMembers": () => complete([]),
  };

  setStoryZero(
    (queryName, args) => VIEWS[queryName ?? ""]?.(args) ?? { current: undefined, details: UNKNOWN },
    undefined,
    { memberId: auth.memberId },
  );

  const modelsKey = availableModelsQueryKey(auth.userId);
  const pace = new Pace("instant");
  const uninstall = installFakeBackend({
    pace,
    rpc: {},
    http: [
      {
        base: "api",
        method: "GET",
        path: `/agent-attachments/drafts/${LAB_AGENT_CONVERSATION_ID}`,
        handle: () =>
          Effect.succeed(
            new Response("[]", { status: 200, headers: { "content-type": "application/json" } }),
          ),
      },
    ],
    uploads: { pace, origin: "https://storybook.invalid/uploads", complete: () => undefined },
    openTab: () => undefined,
  });

  queryClient.setQueryDefaults(modelsKey, { staleTime: "static", retry: false });
  queryClient.setQueryData(modelsKey, {
    models: LAB_AGENT_MODELS,
    availableVendors: { AnthropicClaudeCode: true, OpenAICodex: true },
  });

  onDestroy(() => {
    uninstall();
    pace.clear();
  });

  let scroller = $state<HTMLElement | null>(null);
  let prompt = $state<ReturnType<typeof PromptInput>>();
  let bottomInset = $state(0);

  $effect(() => {
    if (focusRequest > 0) prompt?.focus();
  });
</script>

<div class="flex h-full min-h-0 w-full flex-col" data-activity-live="agent">
  <ConversationTopbar
    {core}
    reserveToggleSpace={false}
    reason={slots.agentReason}
    actions={slots.actions}
    leading={slots.leading}
  />
  <div class="relative min-h-0 flex-1">
    <div bind:this={scroller} class="h-full overflow-y-auto overscroll-contain px-4">
      <div class="mx-auto w-full max-w-3xl">
        <AgentMessageList
          {core}
          {scroller}
          endInset={bottomInset + 24}
          messageActions={false}
          permalinks={false}
        />
      </div>
    </div>
    <PendingSendProvider>
      <PromptInput bind:this={prompt} {core} bind:bottomInset {autofocus} />
    </PendingSendProvider>
  </div>
</div>
