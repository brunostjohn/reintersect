<script lang="ts">
  import type { MentionStatus } from "./mentionStatus";
  import { m } from "@reintersect/copy/messages";
  import { userDisplayName } from "@reintersect/effect/clientUtils";
  import { agentConversationPath } from "@reintersect/effect/schema";
  import { BlobatarAvatar } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { useZeroQuery } from "@reintersect/zero-svelte";
  import { captureException } from "@sentry/svelte";
  import { goto } from "$app/navigation";
  import { useNavigationPrefetch } from "#svelte/navigation/useNavigationPrefetch.svelte.ts";
  import {
    AgentConversationMentionCard,
    MentionCardSkeleton,
    MentionErrorCard,
    MentionUnavailableCard,
  } from "./cards";
  import MentionShell from "./MentionShell.svelte";

  interface Props {
    id: string;
    label: string;
    serializedType: string;
    contextLabel?: string | null;
    class?: string;
  }

  const { id, label, serializedType, contextLabel, class: className }: Props = $props();

  const conversationQuery = useZeroQuery(() => queries.ai.conversation({ id }));
  const conversation = $derived(conversationQuery.current);
  let detailsActive = $state(false);
  const displayLabel = $derived(conversation?.title ?? label);
  const ownerName = $derived(
    userDisplayName(conversation?.member?.user, m.mentions_agent_conversation_owner_fallback()),
  );
  const sharedCount = $derived(
    (conversation?.sharedWithMembers?.length ?? 0) + (conversation?.sharedWithCircles?.length ?? 0),
  );
  const sharedLabel = $derived.by(() => {
    if (sharedCount === 0) return null;
    if (sharedCount === 1) return m.mentions_agent_conversation_shared_once();

    return m.mentions_agent_conversation_shared_ways({ count: sharedCount });
  });
  const status = $derived.by<MentionStatus>(() => {
    if (conversationQuery.error) return "error";
    if (conversationQuery.notFound) return "unavailable";
    if (conversation) return "available";
    return "loading";
  });
  const href = $derived(conversation ? agentConversationPath({ conversationId: id }) : undefined);
  const accessibleLabel = $derived(
    m.mentions_agent_conversation_accessible_label({ label: displayLabel }),
  );

  useNavigationPrefetch(() =>
    detailsActive && conversation && href ? { kind: "agent", id, href } : undefined,
  );

  const activate = () => {
    if (!href) return;
    void goto(href).catch(captureException);
  };
</script>

<MentionShell
  {id}
  label={displayLabel}
  {serializedType}
  typeLabel={m.mentions_type_agent_conversation()}
  {accessibleLabel}
  {contextLabel}
  {status}
  unavailableTitle={m.mentions_agent_conversation_unavailable_title()}
  class={className}
  detailsClass="w-[360px]"
  {href}
  onActivate={activate}
  onDetailsActiveChange={(active) => (detailsActive = active)}
>
  {#snippet chip()}
    <span
      class="inline-flex min-w-0 max-w-full items-center gap-1"
      role="img"
      aria-label={accessibleLabel}
    >
      <BlobatarAvatar {id} class="size-3.5 shrink-0" />
      <span class="min-w-0 max-w-[60ch] shrink truncate no-underline decoration-transparent"
        >{displayLabel}</span
      >
    </span>
  {/snippet}

  {#snippet details()}
    {#if status === "error"}
      <MentionErrorCard />
    {:else if conversation}
      <AgentConversationMentionCard
        {id}
        title={displayLabel}
        {ownerName}
        messageCount={conversation.messageCount}
        lastMessageAt={conversation.lastMessageAt}
        {sharedLabel}
        {href}
      />
    {:else if status === "loading"}
      <MentionCardSkeleton />
    {:else}
      <MentionUnavailableCard label={m.mentions_agent_conversation_unavailable()} />
    {/if}
  {/snippet}
</MentionShell>
