<script lang="ts">
  import type { Snippet } from "svelte";
  import type { DemoProps } from "./types";
  import { CITATIONS } from "./fixtures";
  import PersonAvatar from "./PersonAvatar.svelte";
  import "./citation.css";

  interface Props extends DemoProps {
    source: "engineering" | "design";
    children: Snippet;
  }

  const { state: demoState, onAction, compact = false, source, children }: Props = $props();

  let anchor = $state<HTMLSpanElement>();
  let popup = $state<HTMLSpanElement>();
  let anchorWidth = $state(0);
  let panelHeight = $state(0);
  let position = $state({ left: 16, top: 16, width: 470 });

  const citation = $derived(CITATIONS[source]);
  const progress = $derived(demoState.citation === source ? demoState.citationProgress : 0);
  const placement = $derived(compact ? "" : `translate(${position.left}px, ${position.top}px) `);

  const placePopup = (node: HTMLElement) => {
    const original = node.parentElement;
    const stage = node.closest(".product-replica");
    stage?.appendChild(node);

    return () => original?.appendChild(node);
  };

  $effect(() => {
    const anchorNode = anchor;
    const panel = popup;
    const stage = anchorNode?.closest<HTMLElement>(".product-replica");

    if (!(anchorNode && panel && stage) || compact || demoState.citationProgress === 0) return;

    const stageRect = stage.getBoundingClientRect();
    const sourceRect = anchorNode.getBoundingClientRect();
    const scale = stage.clientWidth / Math.max(1, stageRect.width);
    const width = Math.min(470, stage.clientWidth - 32, Math.max(280, anchorWidth));
    const left = Math.max(
      16,
      Math.min((sourceRect.left - stageRect.left) * scale, stage.clientWidth - width - 16),
    );
    const top = Math.min(
      (sourceRect.bottom - stageRect.top) * scale + 8,
      stage.clientHeight - panelHeight - 16,
    );

    position = { left, top: Math.max(16, top), width };
  });
</script>

<span class="demo-citation-anchor" bind:this={anchor} bind:clientWidth={anchorWidth}>
  <button
    type="button"
    class="demo-citation-trigger"
    data-demo={`citation-${source}`}
    onclick={() => onAction(`cite-${source}`)}
  >
    {@render children()}
  </button>
  <span
    {@attach placePopup}
    class="demo-citation-backdrop"
    style:opacity={compact ? progress : 0}
    aria-hidden="true"
  ></span>
  <span
    {@attach placePopup}
    bind:this={popup}
    bind:clientHeight={panelHeight}
    class="demo-citation-popover"
    data-demo={source === "engineering" ? "citation-popover" : "design-citation-popover"}
    class:demo-citation-mobile={compact}
    style:width={compact ? undefined : `${position.width}px`}
    style:opacity={progress}
    style:transform={`${placement}translateY(${(1 - progress) * 14}px) scale(${0.97 + progress * 0.03})`}
    aria-hidden={progress === 0}
  >
    <span class="demo-citation-handle" aria-hidden="true"></span>
    <span class="demo-citation-header"><span>1 citation</span><span>{citation.title}</span></span>
    <span class="demo-citation-sources">
      <span class="demo-citation-source">
        <span class="demo-citation-avatar">
          <PersonAvatar person={citation.author} class="size-5 shrink-0" />
          <span class="demo-citation-connector"></span>
        </span>
        <span class="demo-citation-body">
          <span class="demo-citation-byline">
            <strong>{citation.author.name}</strong><span>{citation.action}</span
            ><time>{citation.timestamp}</time>
            <button
              class="demo-citation-source-link"
              type="button"
              hidden={!compact}
              data-demo={compact ? `citation-${source === "engineering" ? "source" : "design-source"}` : undefined}
              onclick={() => onAction(`goto-${source}`)}
            >
              Open
            </button>
          </span>
          <span class="demo-citation-quote"><mark>{citation.text}</mark></span>
        </span>
        <button
          type="button"
          class="demo-citation-open"
          hidden={compact}
          data-demo={!compact ? `citation-${source === "engineering" ? "source" : "design-source"}` : undefined}
          aria-label="Open cited conversation"
          onclick={() => onAction(`goto-${source}`)}
        ></button>
      </span>
    </span>
  </span>
</span>
