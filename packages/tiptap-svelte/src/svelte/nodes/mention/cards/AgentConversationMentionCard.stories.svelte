<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AgentConversationMentionCard from "./AgentConversationMentionCard.svelte";

  interface StoryConversation {
    readonly id: string;
    readonly title: string;
    readonly ownerName: string;
    readonly messageCount: number;
    readonly lastMessageAt?: number | null;
    readonly sharedLabel?: string | null;
    readonly href?: string;
  }

  const { Story } = defineMeta({
    title: "Tiptap/Agent Conversation Mention Card",
    parameters: { layout: "fullscreen" },
  });

  const FRAME =
    "w-[360px] overflow-hidden rounded-xl border border-card-foreground/15 bg-primary-foreground text-primary shadow-lg";

  const HOUR_MS = 60 * 60 * 1000;
  const NOW = Date.now();

  const PRICING: StoryConversation = {
    id: "conversation-pricing-rethink",
    title: "Pricing rethink",
    ownerName: "Bruno St John",
    messageCount: 12,
    lastMessageAt: NOW - 2 * HOUR_MS,
    sharedLabel: "Shared 3 ways",
    href: "/agents/conversation-pricing-rethink",
  };

  const FRESH: StoryConversation = {
    id: "conversation-new-chat",
    title: "New Chat",
    ownerName: "someone",
    messageCount: 1,
  };

  const LONG: StoryConversation = {
    id: "conversation-migration-audit",
    title:
      "Audit every hand-written migration against the Prisma index names before the deploy window closes",
    ownerName: "Ada Lovelace",
    messageCount: 148,
    lastMessageAt: NOW - 30 * HOUR_MS,
    sharedLabel: "Shared once",
    href: "/agents/conversation-migration-audit",
  };
</script>

{#snippet panel(conversations: readonly StoryConversation[])}
  <div class="flex flex-col gap-6">
    {#each conversations as conversation (conversation.id)}
      <div class={FRAME}>
        <AgentConversationMentionCard
          id={conversation.id}
          title={conversation.title}
          ownerName={conversation.ownerName}
          messageCount={conversation.messageCount}
          lastMessageAt={conversation.lastMessageAt}
          sharedLabel={conversation.sharedLabel}
          href={conversation.href}
        />
      </div>
    {/each}
  </div>
{/snippet}

{#snippet themed(conversations: readonly StoryConversation[])}
  <div class="grid grid-cols-1 lg:grid-cols-2">
    <div class="bg-background p-8 text-foreground">{@render panel(conversations)}</div>
    <div class="dark bg-background p-8 text-foreground">{@render panel(conversations)}</div>
  </div>
{/snippet}

<Story name="Shared conversation">{@render themed([PRICING])}</Story>

<Story name="Fresh conversation">{@render themed([FRESH])}</Story>

<Story name="Long title">{@render themed([LONG])}</Story>

<Story name="Distinct blobatars">{@render themed([PRICING, FRESH, LONG])}</Story>
