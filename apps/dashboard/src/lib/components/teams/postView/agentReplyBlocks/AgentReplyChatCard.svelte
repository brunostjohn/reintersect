<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { queries } from "@reintersect/zero";
  import ArrowRight from "@lucide/svelte/icons/arrow-right";
  import { m } from "@reintersect/copy/messages";
  import { userDisplayName } from "@reintersect/effect/clientUtils";
  import { BlobatarAvatar, useTimestamp } from "@reintersect/ui";
  import { conversationTurnState } from "@reintersect/zero/helpers";
  import { Array, Predicate } from "effect";
  import { resolve } from "$app/paths";
  import { analytics } from "$lib/analytics";
  import { PopInLine } from "$lib/components/teams/postView/agentRuns";
  import AvatarStack from "$lib/components/ui/AvatarStack.svelte";
  import { useZero } from "$lib/components/zero";
  import { useAgentConversationPrefetchIntent } from "$lib/prefetches/useAgentConversationPrefetch.svelte";
  import { testIdProps } from "$lib/utils";

  interface Props {
    card: NonNullable<QueryResultType<typeof queries.ai.chatCard>>;
    live: boolean;
  }

  const { card, live }: Props = $props();

  const NAME_LIST = new Intl.ListFormat("en-GB", { style: "long", type: "conjunction" });

  const z = useZero();
  const prefetch = useAgentConversationPrefetchIntent(() => ({
    id: card.id,
    origin: card,
    enabled: live,
  }));
  const lastActivity = useTimestamp(() => ({
    time: new Date(card.lastMessageAt),
    live,
    format: "compact",
  }));

  const title = $derived(card.title?.trim() || m.common_labels_untitled_conversation());
  const starter = $derived.by(() => {
    if (card.memberId === z.context?.memberId) return m.circles_agent_chat_block_starter_you();

    const user = card.member?.user;
    return user?.firstName?.trim() || userDisplayName(user, m.circles_former_member());
  });
  const summary = $derived(card.summaries[0]?.summary.trim() || title);
  const turn = $derived(conversationTurnState(card));
  const replying = $derived(
    Predicate.isNotNullable(turn.ongoingStreamId) ||
      Predicate.isNotNullable(turn.generationRequestedAt),
  );
  const line = $derived(
    replying
      ? { text: m.circles_agent_chat_block_replying(), key: "replying" }
      : { text: summary, key: `summary:${summary}` },
  );

  const faces = $derived(
    Array.map(card.participants, (participant) => ({
      id: participant.id,
      memberId: participant.memberId,
      user: participant.member?.user ?? null,
    })),
  );
  const facesLabel = $derived(
    m.circles_agent_chat_block_faces({
      count: faces.length,
      names: NAME_LIST.format(
        Array.map(faces, ({ user }) => userDisplayName(user, m.circles_former_member())),
      ),
    }),
  );

  const captureOpen = () => {
    analytics.capture("circle_agent_chat_card_opened", { conversation_id: card.id });
  };
</script>

<a
  href={resolve(`/agents/${card.id}`)}
  class="group/chat block min-w-0 no-underline outline-none transition-colors hover:bg-muted/40 focus-visible:bg-muted/40 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
  data-chat-card-state={replying ? "replying" : "ready"}
  onclick={captureOpen}
  {@attach live ? prefetch.intent : undefined}
  {...testIdProps("agentChatCard")}
>
  <div class="flex min-w-0 gap-2.5 px-4 py-3.5">
    <BlobatarAvatar id={card.id} animate="hover" class="size-6 shrink-0 [&_svg]:!size-full" />
    <div class="min-w-0 flex-1">
      <p class="truncate text-[15px] font-medium leading-5 text-foreground" {title}>{title}</p>
      <p class="mt-1 truncate text-[12.5px] leading-[1.4] text-muted-foreground tabular-nums">
        {m.circles_agent_chat_block_meta({ name: starter, count: turn.messageCount })}
      </p>
      <p class="mt-2 min-w-0 text-[13px] leading-5 text-foreground/85">
        <PopInLine text={line.text} changeKey={line.key} shimmer={replying && live} />
      </p>
    </div>
  </div>

  <div
    class="flex min-w-0 items-center gap-3 border-t border-[color:var(--thread-rule,hsl(var(--border)/0.7))] px-4 py-2 text-[13px] leading-5 text-muted-foreground"
  >
    {#if faces.length > 0}
      <AvatarStack
        entries={faces}
        size="sm"
        label={facesLabel}
        class="hidden @sm:flex [&>span]:bg-[var(--thread-surface,hsl(var(--background)))] [&>span]:ring-[color:var(--thread-surface,hsl(var(--background)))]"
      />
    {/if}
    <span class="min-w-0 truncate tabular-nums">
      {m.editor_references_last_activity({ time: lastActivity.time })}
    </span>
    <span
      class="ml-auto inline-flex shrink-0 items-center gap-1 transition-colors group-hover/chat:text-foreground group-focus-visible/chat:text-foreground"
    >
      {m.common_actions_open()}
      <ArrowRight class="size-3.5" aria-hidden="true" />
    </span>
  </div>
</a>
