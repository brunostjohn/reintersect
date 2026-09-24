<script lang="ts">
  import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
  import type { CompactionRow, ConversationMessageMeta } from "$lib/components/agents/model";
  import type { ConversationCore } from "./conversationCore.svelte";
  import { cn, MessageKit, setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { setContext } from "svelte";
  import { AssistantMessage } from "$lib/components/agents/messages";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import { ZERO_CONTEXT_KEY } from "$lib/components/zero";
  import ContextCompactionRow from "./ContextCompactionRow.svelte";

  interface Props {
    split?: boolean;
    streaming?: boolean;
  }

  const { split = true, streaming = false }: Props = $props();

  const STORY_SESSION = {
    memberId: "member-story",
    orgId: "organization-story",
    userId: "user-story",
  };

  const FIRST_TEXT = `I traced the override order before changing anything. The bundled stylesheet
paints the viewport black, the inline style on the scrollable element wins over it, and the host div
inherits whatever card it lands in. Three layers, and only one of them is mine to set.`;

  const SECOND_TEXT = `Here is what changed:

1. The vendored viewport is transparent now.
2. The inline background is overridden with an author-important rule.
3. \`theme.background\` stays set, because selection blending reads it.

The terminal now takes the surface of the card it sits in, and selection still reads in both themes.`;

  const FIRST: AgentUIMessage = {
    id: "reply-first-half",
    role: "assistant",
    parts: [{ type: "text", state: "done", text: FIRST_TEXT }],
  };

  const SECOND: AgentUIMessage = $derived({
    id: "reply-second-half",
    role: "assistant",
    parts: [
      streaming
        ? { type: "text", state: "streaming", text: SECOND_TEXT.slice(0, 96) }
        : { type: "text", state: "done", text: SECOND_TEXT },
    ],
  });

  const FIRST_META: ConversationMessageMeta = {
    createdAt: Date.now() - 120_000,
    eventId: "event-first-half",
    sortPath: "02",
  };

  const SECOND_META: ConversationMessageMeta = $derived({
    createdAt: Date.now() - 40_000,
    eventId: "event-second-half",
    sortPath: "04",
    reactions: split
      ? [
          {
            id: "reaction-story",
            emoji: "🎉",
            member: { id: "member-ada", user: { id: "user-ada", firstName: "Ada", lastName: "L" } },
          },
        ]
      : undefined,
  });

  const COMPACTION: CompactionRow = {
    eventId: "event-compaction",
    createdAt: Date.now() - 80_000,
    manual: false,
    state: { status: "done", durationMs: 5400 },
  };

  const core = $derived({
    session: { chat: { status: streaming ? "streaming" : "ready" } },
    uiMessages: [FIRST, SECOND],
    tail: { lastRenderedMessage: SECOND, lastAssistantMessageId: SECOND.id },
    turnSettled: !streaming,
    isCompactionPending: false,
    latestTurnCompacted: split,
    conversationId: "conversation-story",
    reactionsEnabled: true,
    feedbackApi: { clear: () => Promise.resolve(), set: () => Promise.resolve() },
    turnRewrite: { regenerate: () => undefined, retryReply: () => undefined },
  } as unknown as ConversationCore);

  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

  setIsPhoneContext();
  setContext(AUTH_CTX_KEY, STORY_SESSION);
  setContext(ZERO_CONTEXT_KEY, {
    clientID: "storybook",
    context: STORY_SESSION,
    current: {},
    destroyView: () => undefined,
    materialize: () => ({
      current: [],
      details: { type: "complete" },
      destroy: () => undefined,
      updateTTL: () => undefined,
    }),
    mutate: () => ({ client: Promise.resolve(), server: Promise.resolve() }),
  });
</script>

{#snippet reply(message: AgentUIMessage, meta: ConversationMessageMeta, continuesBelow: boolean)}
  <MessageKit.Root
    class={cn(
      "mx-auto flex w-full max-w-3xl isolate flex-col items-start gap-2 rounded-2xl px-0 md:px-6",
      continuesBelow ? "pb-2" : "pb-12",
    )}
  >
    <AssistantMessage {core} {message} {meta} renderedFrom="zero" {continuesBelow} />
  </MessageKit.Root>
{/snippet}

<QueryClientProvider client={queryClient}>
  <Tooltip.Provider>
    <main class="min-h-screen bg-background py-10 text-foreground">
      {#if split}
        {@render reply(FIRST, FIRST_META, true)}

        <ContextCompactionRow row={COMPACTION} visible />
      {/if}

      {@render reply(SECOND, SECOND_META, false)}
    </main>
  </Tooltip.Provider>
</QueryClientProvider>
