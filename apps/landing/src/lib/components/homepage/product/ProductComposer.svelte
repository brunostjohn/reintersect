<script lang="ts">
  import type { DemoProps } from "./types";
  import Icon from "$lib/components/Icon.svelte";
  import { QUESTION, SOURCE_TITLE, TITLE } from "./fixtures";
  import ProductDraftDetails from "./ProductDraftDetails.svelte";
  import "./composer.css";

  const { state: demoState, onAction, compact = false }: DemoProps = $props();

  let contentHeight = $state(0);
  let viewportHeight = $state(0);
  const offset = $derived(
    compact && demoState.pane.target === "similar"
      ? Math.max(0, contentHeight - viewportHeight) * demoState.pane.travel
      : 0,
  );
</script>

<section
  class:demo-composer-compact={compact}
  class="demo-composer-dialog"
  aria-label="New conversation"
>
  <div class="demo-composer-frame">
    <header class="demo-composer-header">
      <button
        type="button"
        class="demo-composer-close"
        aria-label="Close composer"
        onclick={() => onAction("return")}
      >
        <Icon id="x" />
      </button>
      <button type="button" class="demo-circle-control" aria-label="Select conversation circle">
        <span>💜</span><span>Product</span>
      </button>
      <button type="button" class="demo-save-draft">Save as draft</button>
      <button
        type="button"
        class="demo-mobile-post"
        data-demo="post-mobile"
        aria-label="Post conversation"
        onclick={() => onAction("post")}
      >
        <Icon id="send" size={20} />
      </button>
    </header>
    <div class="demo-composer-scroll-window" bind:clientHeight={viewportHeight}>
      <div
        class="demo-composer-document"
        bind:clientHeight={contentHeight}
        style:transform={`translateY(${-offset}px)`}
      >
        <div class="demo-composer-editors">
          <div class="demo-composer-copy" data-demo="draft-focus">
            <h2 class="demo-composer-title" data-demo="draft-title">
              {TITLE}
            </h2>
            <p class="demo-composer-editor" data-demo="draft-body">
              {QUESTION}
            </p>
          </div>
          <div class="demo-draft-details">
            <ProductDraftDetails />
          </div>
        </div>
        {#if demoState.relatedProgress > 0}
          <div
            class="demo-composer-related"
            style:max-height={`${180 * demoState.relatedProgress}px`}
            style:opacity={demoState.relatedProgress}
            style:filter={`blur(${4 * (1 - demoState.relatedProgress)}px)`}
            style:transform={`translateY(${8 * (1 - demoState.relatedProgress)}px) scaleX(${0.97 + 0.03 * demoState.relatedProgress})`}
          >
            <button type="button" class="demo-related-trigger" aria-expanded="true">
              1 similar conversation<Icon id="chevron-down" />
            </button>
            <div class="demo-similar-list" data-demo="related-conversation">
              <button
                type="button"
                class="demo-similar-row"
                data-demo="similar"
                onclick={() => onAction("source")}
              >
                <span class="demo-similar-circle">🧑‍💻 Engineering</span
                ><span class="demo-similar-title">{SOURCE_TITLE}</span>
                <Icon id="arrow-up-right" size={14} />
              </button>
            </div>
          </div>
        {/if}
        <footer class="demo-composer-footer">
          <div class="demo-composer-tools"><Icon id="paperclip" /><Icon id="smile-plus" /></div>
          <button
            type="button"
            class="demo-post-button"
            data-demo="post"
            onclick={() => onAction("post")}
          >
            Post
          </button>
        </footer>
      </div>
    </div>
  </div>
</section>
