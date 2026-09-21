<script lang="ts">
  import type { ConversationCore } from "./conversationCore.svelte";
  import { Tooltip } from "@reintersect/ui";
  import { setContext } from "svelte";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import { ZERO_CONTEXT_KEY } from "$lib/components/zero";
  import ConversationOverlays from "./ConversationOverlays.svelte";

  interface Props {
    state?: "populated" | "loading" | "error" | "empty";
    copied?: boolean;
  }

  const { state = "populated", copied = false }: Props = $props();

  const conversation = $derived({
    id: "story-conversation",
    memberId: "story-member",
    initiatedFromPostId: state === "empty" ? null : "story-post",
    copiedFromId: copied ? "source-conversation" : null,
    sharedWithMembers: [],
    sharedWithCircles: [{ teamId: "story-circle", team: { emoji: "🚀", name: "Product" } }],
  });
  const post = {
    title: {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            {
              type: "text",
              text: "Upcoming quality time — planning the next team gathering and everything we want to discuss",
            },
          ],
        },
      ],
    },
    team: { slug: "product" },
  };
  const details = $derived.by(() => {
    if (state === "loading") return { type: "unknown" };
    if (state === "error")
      return { type: "error", error: { name: "QueryError", message: "Unavailable" } };

    return { type: "complete" };
  });
  const core = $derived({
    conversationId: conversation.id,
    convo: { current: conversation },
  } as unknown as ConversationCore);

  setContext(AUTH_CTX_KEY, { memberId: "story-member" });
  setContext(ZERO_CONTEXT_KEY, {
    clientID: "storybook",
    context: { memberId: "story-member", orgId: "story-org", userId: "story-user" },
    current: {},
    destroyView: () => undefined,
    materialize: (...args: unknown[]) => ({
      get current() {
        if (args[4] === "posts.recent") return state === "populated" ? [post] : [];

        return conversation;
      },
      get details() {
        return details;
      },
      destroy: () => undefined,
      updateTTL: () => undefined,
    }),
  });
</script>

<Tooltip.Provider>
  <div class="bg-background text-foreground relative h-64 w-full">
    <ConversationOverlays {core} />
    <p class="px-4 pt-24 text-sm">Conversation content below the controls.</p>
  </div>
</Tooltip.Provider>
