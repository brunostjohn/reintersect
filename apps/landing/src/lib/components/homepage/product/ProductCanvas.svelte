<script lang="ts">
  import type { DemoProps } from "./types";
  import { SOURCE_STATE } from "$lib/components/homepage/chapter-timeline";
  import Icon from "$lib/components/Icon.svelte";
  import { ENTRANCE_RISE_PX } from "./entrance";
  import ProductAgent from "./ProductAgent.svelte";
  import ProductComposer from "./ProductComposer.svelte";
  import ProductConversation from "./ProductConversation.svelte";
  import ProductGithub from "./ProductGithub.svelte";
  import ProductPane from "./ProductPane.svelte";
  import ProductSidebar from "./ProductSidebar.svelte";
  import "./canvas.css";

  interface Props extends DemoProps {
    fluid?: boolean;
    sourceContext?: "related" | "citation";
  }

  const {
    state,
    onAction,
    compact = false,
    fluid = compact,
    active = false,
    sourceContext = "citation",
  }: Props = $props();

  const conversationState = $derived({ ...state, view: "conversation" as const });
  const paneAlpha = $derived(state.layers.source + state.layers.compose);
  const navigationAlpha = $derived(paneAlpha > 0 ? state.layers.source / paneAlpha : 0);
  const sourceState = $derived(
    paneAlpha > 0
      ? { ...SOURCE_STATE, elapsedMs: state.elapsedMs, pane: state.pane }
      : SOURCE_STATE,
  );
</script>

<div class="product-replica dark" class:product-compact={fluid} data-view={state.view}>
  <div class="product-sidebar-slot"><ProductSidebar {state} {onAction} /></div>
  <div class="product-mobile-topbar">
    <button type="button" aria-label="Toggle sidebar"><Icon id="panel-left" size={20} /></button
    ><button type="button" aria-label="New post" data-demo="new-conversation">
      <Icon id="pen-line" size={20} />
    </button>
  </div>
  <div class="product-content">
    {#if paneAlpha > 0}
      <div class="product-pane product-source-pane" style:opacity={paneAlpha}>
        <div
          class="product-source-navigation"
          style:opacity={navigationAlpha}
          style:transform={`translateY(${-ENTRANCE_RISE_PX * (1 - navigationAlpha)}px)`}
        >
          <button type="button" data-demo="source-back" onclick={() => onAction("return")}>
            <Icon id="arrow-left" size={14} />
            {sourceContext === "related" ? "Back to draft" : "Back to Decision"}
          </button>
          <span>{sourceContext === "related" ? "Related conversation" : "Cited conversation"}</span>
        </div>
        <div class="product-source-content">
          <ProductPane state={sourceState} {compact} {active}>
            <ProductConversation state={sourceState} {onAction} {compact} {active} />
          </ProductPane>
        </div>
      </div>
    {/if}
    {#if state.layers.conversation > 0 || paneAlpha > 0}
      <div
        class="product-pane"
        style:opacity={state.layers.conversation}
        style:transform={`translateX(${16 * (1 - state.layers.conversation)}px)`}
      >
        <ProductPane {state} {compact} {active}>
          <ProductConversation state={conversationState} {onAction} {compact} {active} />
        </ProductPane>
      </div>
    {/if}
    {#if state.layers.agent > 0}
      <div
        class="product-pane"
        style:opacity={state.layers.agent}
        style:transform={`translateX(${24 * (1 - state.layers.agent)}px)`}
      >
        <ProductAgent {state} {onAction} {compact} {active} />
      </div>
    {/if}
  </div>
  {#if state.layers.compose > 0}
    <div
      class="product-modal-backdrop"
      style:opacity={state.layers.compose}
      style:transform={`translateY(${16 * (1 - state.layers.compose)}px)`}
    >
      <ProductComposer {state} {onAction} {compact} {active} />
    </div>
  {/if}
  {#if state.layers.github > 0}
    <div
      class="product-github-layer"
      style:opacity={state.layers.github}
      style:transform={`translateY(${20 * (1 - state.layers.github)}px)`}
    >
      <ProductGithub {state} {onAction} {compact} {active} />
    </div>
  {/if}
</div>
