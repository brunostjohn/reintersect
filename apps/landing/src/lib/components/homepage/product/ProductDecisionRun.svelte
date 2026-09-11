<script lang="ts">
  import type { DemoState } from "./types";
  import Icon from "$lib/components/Icon.svelte";
  import {
    DECISION_RUN_REVEAL_MS,
    entranceRise,
    PROCESSING_STEP_STAGGER_MS,
    staggeredEntrance,
  } from "./entrance";
  import { MAYA } from "./fixtures";
  import "./decision-run.css";

  interface Props {
    state: DemoState;
    docked?: boolean;
  }

  const { state, docked = false }: Props = $props();

  const stages = [
    { id: "gathering", label: "Gathering the conversation" },
    { id: "extracting", label: "Extracting relevant context" },
    { id: "composing", label: "Composing the decision" },
  ];
  const activeIndex = $derived(
    docked
      ? Math.min(2, Math.floor(state.updateProgress * 3))
      : Math.max(
          0,
          stages.findIndex((stage) => stage.id === state.decisionPhase),
        ),
  );
</script>

<div class="demo-decision-run" class:demo-decision-run-docked={docked}>
  <span class="demo-decision-run-glow" style:animation-delay={`${-state.elapsedMs}ms`}></span>
  <div class="demo-decision-run-heading">
    <div class="demo-decision-run-heading-main">
      <span class="demo-decision-run-name shimmer">{docked ? "Updating" : "Resolving"}</span>
      <span class="demo-decision-run-current">{stages[activeIndex].label.toLowerCase()}</span>
      <Icon id="chevron-down" size={14} aria-hidden="true" />
    </div>
    <span class="demo-decision-run-cancel">Cancel</span>
  </div>
  <div class="demo-decision-run-stages">
    {#each stages as stage, index (stage.id)}
      {@const reveal = staggeredEntrance({
        progress: state.pendingEntranceProgress,
        durationMs: DECISION_RUN_REVEAL_MS,
        index,
        stepMs: PROCESSING_STEP_STAGGER_MS,
      })}
      <div
        class="demo-decision-run-stage"
        class:active={index === activeIndex}
        class:complete={index < activeIndex}
        style:opacity={reveal}
        style:transform={entranceRise(reveal)}
      >
        <span class="demo-decision-run-dot" style:animation-delay={`${-state.elapsedMs}ms`}></span>
        <span>{stage.label}</span>
      </div>
      {#if index < stages.length - 1}
        <span
          class="demo-decision-run-connector"
          class:complete={index < activeIndex}
          style:opacity={reveal}
          aria-hidden="true"
        ></span>
      {/if}
    {/each}
  </div>
  <p>Started by <strong>{MAYA.name}</strong> just now.</p>
</div>
