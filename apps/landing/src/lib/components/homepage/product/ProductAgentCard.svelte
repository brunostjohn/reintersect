<script lang="ts">
  import type { DemoProps } from "./types";
  import { BlobatarAvatar } from "@reintersect/ui";
  import Icon from "$lib/components/Icon.svelte";
  import { AGENT } from "./agent-fixtures";
  import { MAYA } from "./fixtures";
  import PersonAvatar from "./PersonAvatar.svelte";
  import ProductProviderIcon from "./ProductProviderIcon.svelte";
  import ProductRunWords from "./ProductRunWords.svelte";
  import "./agent-card.css";

  const { state, onAction }: DemoProps = $props();

  const lines = $derived([
    "Starting…",
    "Reading the decision",
    "Finding the checklist steps",
    "Removing four steps and fixing the tests",
    state.view === "source"
      ? "Added completion events for every checklist step"
      : "Opened a draft PR for the three-step checklist",
  ]);
  const phase = $derived(
    { request: 0, starting: 0, reading: 1, inspecting: 2, working: 3, complete: 4 }[
      state.agentPhase
    ],
  );
  const pulse = $derived((1 - Math.cos((state.agentElapsedMs / 2300) * Math.PI * 2)) / 2);

  const direction = (index: number) => {
    if (index === phase) return "incoming";
    if (index === phase - 1) return "outgoing";

    return "hidden";
  };
</script>

<div class="demo-run-card" data-run-row>
  <span
    class="demo-run-card-glow"
    style:opacity={state.agentPhase === "complete" ? 0 : 0.25 + pulse * 0.4}
  ></span>
  <button
    type="button"
    class="demo-run-card-link"
    data-demo="agent-card"
    onclick={() => onAction("open-agent")}
  >
    <BlobatarAvatar id={AGENT.id} name={AGENT.name} class="size-7 shrink-0" />
    <span class="demo-run-provider"><ProductProviderIcon class="size-3.5" /></span>
    <span class="demo-run-status" class:demo-run-complete={state.agentPhase === "complete"}>
      <span class="demo-run-lines" style:--demo-time={`${state.elapsedMs}ms`}>
        {#each lines as line, index (line)}
          <ProductRunWords
            text={line}
            direction={direction(index)}
            progress={phase === 0 ? 1 : state.statusProgress}
            shimmer={state.agentPhase !== "complete" && index === phase}
          />
        {/each}
        <span class="sr-only">{lines[phase]}</span>
      </span>
      <span
        class="demo-run-elapsed"
        hidden={state.agentPhase === "complete" || state.agentElapsedMs < 1000}
        >{Math.floor(state.agentElapsedMs / 1000)}s</span
      >
      <span class="demo-run-state-icon" hidden={state.agentPhase !== "complete"}>
        <Icon id="circle-check-big" size={14} />
      </span>
    </span>
    <PersonAvatar person={MAYA} class="size-4 shrink-0" />
    <span class="demo-run-owner">{MAYA.name}</span>
    <time class="demo-run-time">now</time>
  </button>
  <span class="demo-run-menu"><Icon id="ellipsis" size={16} /></span>
</div>
