<script lang="ts">
  import type { DemoProps } from "./types";
  import Icon from "$lib/components/Icon.svelte";
  import { ENTRANCE_RISE_BLOCK_PX, ENTRANCE_RISE_PX, entranceRise } from "./entrance";
  import {
    LEO,
    MAYA,
    QUESTION,
    REPLIES,
    SAM,
    SOURCE_REPLIES,
    SOURCE_TEXT,
    SOURCE_TITLE,
    TITLE,
  } from "./fixtures";
  import PersonAvatar from "./PersonAvatar.svelte";
  import ProductAgentCard from "./ProductAgentCard.svelte";
  import ProductDecision from "./ProductDecision.svelte";
  import ProductDraftDetails from "./ProductDraftDetails.svelte";
  import { permalinkRingShadow } from "./permalink-ring";
  import { reactionBorder, reactionCountColour } from "./reaction-palettes";
  import { getVisibleReplyStatistics } from "./reply-statistics";
  import "./conversation.css";

  const { state: demoState, onAction, compact = false }: DemoProps = $props();

  let decisionHeight = $state(0);
  const source = $derived(demoState.view === "source");
  const author = $derived(source ? SAM : MAYA);
  const title = $derived(source ? SOURCE_TITLE : TITLE);
  const clarification = $derived(demoState.clarificationProgress);
  const insertion = $derived(demoState.decisionInsertionProgress);
  const reservedDecision = $derived(
    source || insertion === 0 || insertion === 1 ? 0 : decisionHeight,
  );
  const replies = $derived(source ? SOURCE_REPLIES : REPLIES);
  const replyStatistics = $derived(
    getVisibleReplyStatistics({
      replies,
      replyReveals: source ? replies.map(() => 1) : demoState.replyReveals,
      nestedReply: source ? undefined : { author: MAYA, progress: demoState.subreplyProgress },
      clarification: source ? undefined : { author: SAM, progress: clarification },
    }),
  );
</script>

<section class="demo-conversation" class:demo-conversation-compact={compact} aria-label={title}>
  <div class="demo-conversation-breadcrumb">
    <span>{source ? "🧑‍💻 Engineering" : "💜 Product"}</span><Icon id="chevron-right" size={14} />
    <span>{title}</span>
  </div>
  <div class="demo-conversation-opening">
    <div class="demo-post-author">
      <PersonAvatar person={author} class="size-8 shrink-0" />
      <div><strong>{author.name}</strong><span>{source ? "Engineering" : "Product"}</span></div>
      <div class="demo-post-meta">
        <time>{source ? "Tuesday" : "20m"}</time><Icon id="bell" size={14} />
        <Icon id="ellipsis" size={16} />
      </div>
    </div>
    <h2 class="demo-post-title" data-demo="conversation-title">{title}</h2>
  </div>
  <div class="demo-conversation-flow" style:padding-bottom={`${reservedDecision}px`}>
    {#if source}
      <div class="demo-source-decision" data-demo="source-decision">
        <ProductDecision state={demoState} {onAction} {compact} />
      </div>
    {:else}
      <div
        class="demo-decision-slot"
        class:demo-decision-slot-static={insertion === 1}
        bind:offsetHeight={decisionHeight}
        style:display={insertion === 0 ? "none" : undefined}
        data-demo="decision"
      >
        <ProductDecision state={demoState} {onAction} {compact} />
      </div>
    {/if}
    <div class="demo-after-decision" style:transform={`translateY(${reservedDecision}px)`}>
      <div class="demo-post-details">
        <p class="demo-post-body" data-demo={source ? "source-quote" : undefined}>
          {source ? SOURCE_TEXT : QUESTION}
        </p>
        {#if !source}
          <ProductDraftDetails />
        {/if}
        <div
          class="demo-agent-insert"
          style:display={source || demoState.agentCardProgress > 0 ? undefined : "none"}
          style:grid-template-rows={`${source ? 1 : demoState.agentCardProgress}fr`}
        >
          <div class="demo-agent-insert-content">
            <div
              class="demo-agent-runs"
              data-runs-active={!source && demoState.agentPhase !== "complete" ? "" : undefined}
              data-state="open"
            >
              <div class="demo-agent-runs-trigger" aria-hidden="true">
                <Icon id="bot" size={14} />
                <span>Agents</span>
                <Icon id="chevron-down" class="demo-agent-runs-chevron" size={14} />
              </div>
              <div class="demo-agent-runs-content">
                <div
                  class="demo-run-slot"
                  style:opacity={source ? 1 : demoState.agentCardProgress}
                  style:filter={`blur(${4 * (1 - (source ? 1 : demoState.agentCardProgress))}px)`}
                  style:transform={`translateY(${ENTRANCE_RISE_PX * (1 - (source ? 1 : demoState.agentCardProgress))}px) scaleX(${0.97 + 0.03 * (source ? 1 : demoState.agentCardProgress)})`}
                >
                  <ProductAgentCard
                    state={source ? { ...demoState, agentPhase: "complete", agentCardProgress: 1 } : demoState}
                    {onAction}
                    {compact}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
        <div class="demo-post-actions">
          <span class="demo-post-icon"><Icon id="smile-plus" size={16} /></span>
          <button
            type="button"
            class="demo-post-icon"
            style:display={source || demoState.decision ? "none" : "inline-flex"}
            data-demo="resolve"
            aria-label="Resolve this conversation"
          >
            <Icon id="gavel" size={16} />
          </button>
          <button
            type="button"
            class="demo-post-icon"
            data-demo="execute"
            aria-label="Execute this conversation"
          >
            <Icon id="bot" size={16} />
          </button>
        </div>
        <div class="demo-activity-heading">
          <h3>Activity</h3>
          <div class="demo-reply-count">
            {#if replyStatistics.commenters.length > 0}
              <div>
                {#each replyStatistics.commenters as person (person.id)}
                  <PersonAvatar {person} class="size-4 shrink-0" />
                {/each}
              </div>
            {/if}
            <span
              style:opacity={demoState.replyCountProgress}
              style:transform={entranceRise(demoState.replyCountProgress)}
            >
              {replyStatistics.count}
              {replyStatistics.count === 1 ? "reply" : "replies"}
            </span>
          </div>
          <span class="demo-here"><i></i>{source ? "2" : "3"} here</span>
        </div>
      </div>
      <div class="demo-replies">
        {#each replies as reply, index (reply.id)}
          <article
            class="demo-reply"
            class:demo-reply-highlighted={demoState.highlightReply === reply.id}
            style:display={source || (demoState.replyReveals[index] ?? 0) > 0 ? undefined : "none"}
            style:opacity={source ? 1 : (demoState.replyReveals[index] ?? 0)}
            style:transform={source
              ? undefined
              : entranceRise(demoState.replyReveals[index] ?? 0, ENTRANCE_RISE_BLOCK_PX)}
            data-demo={`reply-${reply.id}`}
            data-demo-reply={reply.id}
          >
            <div class="demo-reply-author">
              <PersonAvatar person={reply.author} class="size-6 shrink-0" />
              <strong>{reply.author.name}</strong><time>{reply.timestamp}</time>
              <Icon id="ellipsis" size={16} />
            </div>
            <p>{reply.text}</p>
            <div class="demo-reaction-chips">
              {#each reply.reactions as reaction (reaction.emoji)}
                <button
                  type="button"
                  class="demo-reaction-chip"
                  style:--reaction-border={reactionBorder(reaction.emoji)}
                  style:--reaction-count={reactionCountColour(reaction.emoji)}
                  aria-label={`${reaction.emoji} reaction. ${reaction.count} ${
                    reaction.count === 1 ? "person has" : "people have"
                  } reacted.`}
                >
                  <span class="demo-reaction-chip-inner">
                    <span class="demo-reaction-emoji">{reaction.emoji}</span>
                    <span class="demo-reaction-count">{reaction.count}</span>
                  </span>
                </button>
              {/each}
              <button type="button" class="demo-reaction-picker" aria-label="Add a reaction">
                <Icon id="smile-plus" size={16} />
              </button>
            </div>
            {#if !source && index === 0}
              <div
                class="demo-subreply"
                data-demo="reply-subreply"
                style:display={demoState.subreplyProgress === 0 ? "none" : undefined}
                style:opacity={demoState.subreplyProgress}
                style:transform={entranceRise(demoState.subreplyProgress)}
              >
                <div class="demo-reply-author">
                  <PersonAvatar person={MAYA} class="size-6 shrink-0" />
                  <strong>{MAYA.name}</strong><time>10m</time>
                </div>
                <p>
                  fair. I only have last week’s numbers and they’re rough. Sam, do you have the
                  per-step ones?
                </p>
              </div>
            {/if}
          </article>
        {/each}
        <article
          class="demo-reply demo-update-reply"
          style:display={clarification === 0 ? "none" : undefined}
          style:opacity={source ? 0 : clarification}
          style:transform={source ? undefined : entranceRise(clarification)}
          style:box-shadow={permalinkRingShadow(demoState.clarificationRingAlpha)}
          data-demo="reply-clarification"
        >
          <div class="demo-reply-author">
            <PersonAvatar person={SAM} class="size-6" /><strong>{SAM.name}</strong
            ><time>just now</time
            ><span
              class="demo-reply-new"
              style:display={demoState.clarificationSeenProgress === 1 ? "none" : undefined}
              style:opacity={1 - demoState.clarificationSeenProgress}
              >New</span
            >
          </div>
          <p>
            One thing: the extension sets up the Chrome import, so the board’s empty state has to
            link to it.
          </p>
        </article>
      </div>
      <div class="demo-reply-composer">
        <div
          class="demo-post-typing-shell"
          style:display={source || demoState.typingProgress === 0 ? "none" : undefined}
          style:grid-template-rows={`${demoState.typingProgress}fr`}
        >
          <div class="demo-post-typing">
            <div
              class="demo-post-typing-row"
              style:--demo-time={`${demoState.elapsedMs}ms`}
              style:opacity={demoState.typingProgress}
              style:transform={entranceRise(demoState.typingProgress)}
            >
              <PersonAvatar person={LEO} class="size-6 shrink-0" />
              <span class="shimmer">{LEO.name} is typing…</span>
            </div>
          </div>
        </div>
        <div class="demo-reply-composer-well">
          <p>Leave a reply...</p>
          <div class="demo-reply-composer-controls">
            <Icon id="paperclip" size={16} /><Icon id="smile-plus" size={16} />
            <Icon id="gavel" size={16} />
            <span><Icon id="arrow-up" size={16} /></span>
          </div>
        </div>
      </div>
    </div>
  </div>
</section>
