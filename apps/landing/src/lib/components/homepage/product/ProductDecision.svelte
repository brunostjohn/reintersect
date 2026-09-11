<script lang="ts">
  import type { DemoProps } from "./types";
  import Icon from "$lib/components/Icon.svelte";
  import {
    DECISION_ACTION_STAGGER_MS,
    DECISION_ACTIONS_REVEAL_MS,
    ENTRANCE_RISE_BLOCK_PX,
    entranceRise,
    staggeredEntrance,
  } from "./entrance";
  import { CHECKLIST, DECISION_SUMMARY, DECISION_TITLE, MAYA, PEOPLE, SAM } from "./fixtures";
  import PersonAvatar from "./PersonAvatar.svelte";
  import ProductCitation from "./ProductCitation.svelte";
  import ProductDecisionRun from "./ProductDecisionRun.svelte";
  import { permalinkRingShadow } from "./permalink-ring";
  import "./decision.css";

  const { state: demoState, onAction, compact = false }: DemoProps = $props();

  let decisionHeight = $state(0);
  let loaderHeight = $state(0);
  let updateHeight = $state(0);
  const id = $props.id();
  const source = $derived(demoState.view === "source");
  const title = $derived(source ? "Track every checklist step" : DECISION_TITLE);
  const summary = $derived(
    source
      ? "Record a completion event for each checklist step so the funnel shows where new workspaces stop."
      : DECISION_SUMMARY,
  );
  const actionItems = $derived(
    source
      ? [
          {
            owner: SAM,
            text: "Add per-step completion events to the checklist.",
            source: "engineering",
          },
        ]
      : CHECKLIST,
  );
  const participants = $derived(source ? [MAYA] : PEOPLE);
  const resolver = $derived(source ? SAM : MAYA);
  const replyCount = $derived(source ? 1 : demoState.replyCount);
  const updating = $derived(
    demoState.decisionPhase === "updating"
      ? Math.min(1, demoState.updateProgress * 12, (1 - demoState.updateProgress) * 12)
      : 0,
  );
  const pendingEntrance = $derived(demoState.pendingEntranceProgress);
  const updateOffset = $derived(updating * Math.max(0, updateHeight - 1));
  const stackHeight = $derived.by(() => {
    if (demoState.decisionPhase === "none") return "0px";
    if (demoState.decisionProgress === 1) return "auto";

    const loaderPresence =
      demoState.decisionProgress === 0 ? pendingEntrance : 1 - demoState.decisionProgress;

    return `${loaderHeight * loaderPresence + decisionHeight * demoState.decisionProgress + updateOffset}px`;
  });
  const loaderOpacity = $derived(
    demoState.decisionPhase === "none" ? 0 : pendingEntrance * (1 - demoState.decisionProgress),
  );
  const loaderScale = $derived(0.97 + pendingEntrance * 0.03);
  const loaderBlur = $derived((1 - pendingEntrance) * 4);
</script>

<div
  class="demo-decision-stack"
  data-demo={source ? "source-decision" : "decision"}
  style:height={stackHeight}
  style:padding-bottom={`${demoState.decisionProgress === 1 ? updateOffset : 0}px`}
>
  <div
    class="demo-decision-loader"
    data-demo={source ? "source-decision-processing" : "decision-processing"}
    bind:clientHeight={loaderHeight}
    style:opacity={loaderOpacity}
    style:filter={`blur(${loaderBlur}px)`}
    style:transform={`translateY(${demoState.decisionProgress * -8}px) scaleX(${loaderScale})`}
  >
    <ProductDecisionRun state={demoState} />
  </div>
  <div
    class="demo-decision-update"
    bind:clientHeight={updateHeight}
    style:opacity={updating}
    style:transform={`translateY(${(1 - updating) * 8}px)`}
  >
    <ProductDecisionRun state={demoState} docked />
  </div>
  <section
    class="demo-decision"
    bind:clientHeight={decisionHeight}
    aria-label="Published Decision"
    style:opacity={demoState.decisionProgress * (1 - updating * 0.2)}
    style:transform={`translateY(${(1 - demoState.decisionProgress) * 12 + updateOffset}px)`}
    style:--update-presence={updating}
  >
    <div class="demo-decision-heading">
      <Icon id="gavel" size={14} /><span>Decision</span>
      <button
        class="demo-decision-menu"
        type="button"
        data-demo={source ? "source-decision-menu" : "decision-menu"}
        aria-label="Decision actions"
      >
        <Icon id="ellipsis" size={16} />
      </button>
      <div
        class="demo-decision-menu-content"
        style:opacity={demoState.decisionMenuProgress}
        style:transform={`translateY(${(1 - demoState.decisionMenuProgress) * -4}px) scale(${0.96 + demoState.decisionMenuProgress * 0.04})`}
      >
        <button type="button" data-demo={source ? "source-update" : "update"}>
          <Icon id="refresh-cw" size={16} />Update decision
        </button>
        <span></span>
        <button type="button" class="demo-decision-remove">
          <Icon id="trash" size={16} />Remove decision
        </button>
      </div>
    </div>
    <div data-demo={source ? "source-decision-summary" : "decision-summary"}>
      <h3 class="demo-decision-title">{title}</h3>
      <p class="demo-decision-summary">{summary}</p>
    </div>
    <div class="demo-decision-document">
      <div
        class="demo-decision-actions-shell"
        data-demo={source ? "source-decision-actions" : "decision-actions"}
        style:grid-template-rows={`${demoState.actionsProgress}fr`}
      >
        <div
          class="demo-decision-actions-content"
          style:opacity={demoState.actionsProgress}
          style:clip-path={`inset(0 0 ${(1 - demoState.actionsProgress) * 100}% 0)`}
        >
          <h4 class="demo-decision-section-label">Action items</h4>
          <div class="demo-decision-actions">
            {#each actionItems as item, index (item.owner.id)}
              {@const reveal = staggeredEntrance({
                progress: demoState.actionsProgress,
                durationMs: DECISION_ACTIONS_REVEAL_MS,
                index,
                stepMs: DECISION_ACTION_STAGGER_MS,
              })}
              <div
                class="demo-decision-action"
                style:opacity={reveal}
                style:transform={entranceRise(reveal)}
              >
                <span
                  class="demo-decision-person"
                  class:demo-decision-self={item.owner.id === MAYA.id}
                  ><PersonAvatar person={item.owner} class="size-3.5 shrink-0" />
                  <span>{item.owner.name}</span></span
                > {item.text}
              </div>
            {/each}
          </div>
        </div>
      </div>
      <div class="demo-decision-context">
        <button
          type="button"
          class="demo-decision-context-toggle"
          data-demo={source ? "source-context" : "context"}
          aria-expanded={demoState.decisionContext}
          aria-controls={`${id}-context`}
          onclick={() => onAction("toggle-context")}
        >
          Context<Icon
            id="chevron-down"
            size={14}
            style={`transform:rotate(${demoState.contextProgress * 180}deg)`}
          />
        </button>
        <div
          class="demo-decision-context-shell"
          style:grid-template-rows={`${demoState.contextProgress}fr`}
        >
          <div
            id={`${id}-context`}
            class="demo-decision-context-content"
            style:opacity={demoState.contextProgress}
            style:clip-path={`inset(0 0 ${(1 - demoState.contextProgress) * 100}% 0)`}
            style:transform={`translateY(${(1 - demoState.contextProgress) * -6}px)`}
          >
            <h4>Why three steps</h4>
            <div
              class="demo-decision-reason"
              data-demo={source ? "source-context-claim" : "context-claim"}
            >
              <ProductCitation state={demoState} {onAction} {compact} source="engineering"
                >Everything after the board is under 15%.</ProductCitation
              >
              Cutting steps nobody reaches costs nothing and shortens the path to a first board.
            </div>
            <h4>What needs to change first</h4>
            <div class="demo-decision-reason">
              <ProductCitation state={demoState} {onAction} {compact} source="design"
                >The checklist card and the board empty state need the new steps before this ships.</ProductCitation
              >
            </div>
            <h4>Alternatives considered</h4>
            <p>
              Keep all seven and reorder them. Rejected: the drop-off is about count, not order.
            </p>
            <div
              class="demo-decision-updated-shell"
              style:grid-template-rows={`${demoState.updatedDecisionProgress}fr`}
            >
              <div class="demo-decision-updated-content">
                <p
                  class="demo-decision-updated-note"
                  data-demo={source ? "source-updated-clause" : "updated-clause"}
                  style:opacity={demoState.updatedDecisionProgress}
                  style:transform={entranceRise(
                    demoState.updatedDecisionProgress,
                    ENTRANCE_RISE_BLOCK_PX,
                  )}
                  style:box-shadow={permalinkRingShadow(demoState.updatedRingAlpha)}
                  style:--note-surface={demoState.updatedNoteSurface}
                >
                  Link the browser extension from the board’s empty state so imports keep working.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
    <div class="demo-decision-footer">
      <div class="demo-decision-contributors">
        {#each participants as person (person.id)}
          <PersonAvatar {person} class="size-[22px] shrink-0 ring-2 ring-card" />
        {/each}
      </div>
      <div class="demo-decision-attribution">
        <p>
          Based on <span>{replyCount} {replyCount === 1 ? "reply" : "replies"}</span> from
          <span
            >{participants.length}
            {participants.length === 1 ? "contributor" : "contributors"}</span
          >
        </p>
        <p>
          Resolved by <span>{resolver.name}</span> <time>{source ? "Tuesday" : "just now"}</time>
        </p>
      </div>
    </div>
  </section>
</div>
