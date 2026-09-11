<script lang="ts">
  import type { DemoProps } from "./types";
  import Icon from "$lib/components/Icon.svelte";
  import {
    GITHUB_APP_HEADER,
    GITHUB_APP_HEADER_NARROW,
    GITHUB_COMMENT,
    GITHUB_COMMIT,
    GITHUB_MERGE_BOX,
    GITHUB_PR_HEADER,
    GITHUB_SIDEBAR,
  } from "./github-markup";
  import ProductPane from "./ProductPane.svelte";
  import "./github.css";

  const { state, onAction, compact = false, active = false }: DemoProps = $props();

  const progress = $derived(state.layers.github);
  const appHeader = $derived(compact ? GITHUB_APP_HEADER_NARROW : GITHUB_APP_HEADER);
</script>

<section
  class="demo-github"
  aria-label="Illustrative GitHub pull request"
  data-demo="github"
  style:opacity={progress}
>
  <div class="demo-github-browser">
    <div class="demo-github-navigation">
      <button
        type="button"
        data-demo="github-back"
        aria-label="Back to agent conversation"
        onclick={() => onAction("return")}
      >
        <Icon id="arrow-left" size={16} />
      </button><span>github.com/fathom/app/pull/212</span>
    </div>
  </div>
  <div class="demo-github-document-pane">
    <ProductPane {state} {compact} {active}>
      <div class="demo-github-document" data-demo="github-document">
        {@html appHeader}
        <div data-demo="github">
          <div class="demo-github-container" data-demo="github-overview">
            {@html GITHUB_PR_HEADER}
            <div class="demo-github-layout">
              <div class="demo-github-conversation">
                <div class="demo-github-discussion">
                  {@html GITHUB_COMMENT}
                  {@html GITHUB_COMMIT}
                </div>
                {@html GITHUB_MERGE_BOX}
              </div>
              {@html GITHUB_SIDEBAR}
            </div>
          </div>
        </div>
      </div>
    </ProductPane>
  </div>
</section>
