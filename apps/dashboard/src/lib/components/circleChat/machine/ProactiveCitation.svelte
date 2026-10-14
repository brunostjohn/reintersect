<script module lang="ts">
  const ROW_CLASS =
    "-mx-1.5 grid min-w-0 grid-cols-[1rem_minmax(0,1fr)] items-start gap-x-2 rounded-md px-1.5 py-0.5 text-left text-xs leading-5";
  const LINK_CLASS = `${ROW_CLASS} group/citation transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`;
  const TEXT_CLASS = "line-clamp-2 [@container_proactive_(min-width:32rem)]:line-clamp-1";
  const LABEL_CLASS = "font-medium text-foreground/80";
  const DETAIL_CLASS =
    "text-muted-foreground transition-colors group-hover/citation:text-foreground/80";
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import type { ProactiveCitation } from "./machineRows";
  import Gavel from "@lucide/svelte/icons/gavel";
  import MessageSquare from "@lucide/svelte/icons/message-square";
  import MessagesSquare from "@lucide/svelte/icons/messages-square";
  import { m } from "@reintersect/copy/messages";
  import { queries } from "@reintersect/zero";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { useChatInteraction } from "$lib/components/circleChat/chat/chatInteraction.svelte";
  import { citedMessage } from "$lib/components/circleChat/rowLabels";
  import ActorAvatar from "$lib/components/identity/ActorAvatar.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { citationByline, relatedElsewhere } from "./machineRows";

  interface Props {
    citation: ProactiveCitation;
    live: boolean;
  }

  const { citation, live }: Props = $props();

  const auth = useAuthContext();
  const interaction = useChatInteraction();

  const now = Date.now();

  const entry = useZeroQuery(
    () =>
      citation.kind === "message" && live
        ? queries.circleChat.streamEntry({ teamId: interaction.teamId, key: citation.messageId })
        : undefined,
    { ttl: "1m" },
  );

  const cited = $derived(
    entry.current?.message === undefined
      ? null
      : citedMessage(entry.current.message, auth.memberId),
  );
</script>

{#snippet source(glyph: Snippet, label: string, detail: string, quoted: boolean)}
  <span class="flex h-5 items-center justify-center" aria-hidden="true">{@render glyph()}</span>
  <span class={TEXT_CLASS}>
    <span class={LABEL_CLASS}>{label}</span>
    {#if detail}
      <svelte:element this={quoted ? "q" : "span"} class={DETAIL_CLASS}>{detail}</svelte:element>
    {/if}
  </span>
{/snippet}

{#snippet gavel()}
  <Gavel class="size-3.5 text-emerald-600 dark:text-emerald-400" />
{/snippet}

{#snippet thread()}
  <MessagesSquare class="size-3.5 text-muted-foreground" />
{/snippet}

{#snippet bubble()}
  <MessageSquare class="size-3.5 text-muted-foreground" />
{/snippet}

{#if citation.kind === "decision"}
  {@const { title, href } = citation.decision}
  {#if href}
    <a {href} class={LINK_CLASS} data-proactive-citation="decision">
      {@render source(gavel, m.common_labels_decision(), title, false)}
    </a>
  {:else}
    <span class={ROW_CLASS} data-proactive-citation="decision">
      {@render source(gavel, m.common_labels_decision(), title, false)}
    </span>
  {/if}
{:else if citation.kind === "conversation"}
  {@const related = citation.conversation}
  {@const elsewhere = relatedElsewhere(related, interaction.teamSlug)}
  {@const label =
    elsewhere && related.circleName !== null
      ? m.circle_chat_machine_proactive_conversation_in({ circle: related.circleName })
      : m.circle_chat_machine_proactive_conversation()}
  {#if elsewhere && related.href !== null}
    <a href={related.href} class={LINK_CLASS} data-proactive-citation="conversation">
      {@render source(thread, label, related.title, false)}
    </a>
  {:else}
    <button
      type="button"
      class={LINK_CLASS}
      onclick={() => interaction.openConversation(related.postId, "proactive")}
      data-proactive-citation="conversation"
      {@attach interaction.paneIntent?.attach({ postId: related.postId })}
    >
      {@render source(thread, label, related.title, false)}
    </button>
  {/if}
{:else}
  {@const messageId = citation.messageId}
  <button
    type="button"
    class={LINK_CLASS}
    onclick={() => interaction.jumpToMessage(messageId)}
    data-proactive-citation="message"
  >
    {#if cited}
      {@const author = cited.author}
      {#snippet face()}
        <ActorAvatar identity={author.identity} sizes="16px" class="size-4" />
      {/snippet}
      {@render source(
        face,
        citationByline({ name: author.shortName, at: cited.at, now }),
        cited.snippet.trim(),
        true,
      )}
    {:else}
      {@render source(bubble, m.circle_chat_machine_proactive_message(), "", false)}
    {/if}
  </button>
{/if}
