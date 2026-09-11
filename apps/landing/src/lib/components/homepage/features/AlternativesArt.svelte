<script lang="ts">
  import type { FeatureArtProps } from "$lib/components/homepage/feature-types";

  const { expanded }: FeatureArtProps = $props();

  const ALTERNATIVES = [
    {
      id: "workspace-wide",
      disposition: "Rejected",
      statement: "Keep all seven steps.",
      reason: "Nobody reaches the last four.",
    },
    {
      id: "workspace-invite",
      disposition: "Rejected",
      statement: "Reorder the seven steps.",
      reason: "The drop-off is about count, not order.",
    },
    {
      id: "copy-first",
      disposition: "Superseded",
      statement: "Make the extension step optional.",
      reason: "It moves to the board’s empty state instead.",
    },
  ];
</script>

<div class="scene" class:expanded>
  <section class="ft-fragment card">
    <div class="summary-row">Context</div>
    <div class="content">
      {#if expanded}
        <h3>Why three steps</h3>
        <p>
          Everything after the board is under 15%. Cutting steps nobody reaches shortens the path to
          a first board.
        </p>
      {/if}
      <h3 class="alternatives">Alternatives considered</h3>
      <ul>
        {#each ALTERNATIVES as item, index (item.id)}
          <li>
            <strong class:ft-pulse={index === 0}>{item.disposition}</strong>
            <span class:ft-shimmer={index === 1} style:--replay-delay="300ms"
              >{item.statement}</span
            >
            <em>{item.reason}</em>
          </li>
        {/each}
      </ul>
    </div>
  </section>
</div>

<style>
  .scene {
    position: absolute;
    inset: 0;
  }
  .expanded {
    position: relative;
    display: flex;
    flex-direction: column;
  }
  .card {
    top: 14px;
    right: -720px;
    bottom: -48px;
    left: 20px;
    padding: 20px 24px 0;
  }
  .summary-row {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 0;
    color: var(--pd-muted-fg);
    font-size: 11px;
    font-weight: 600;
    line-height: 1;
    letter-spacing: 0.09em;
    text-transform: uppercase;
  }
  .summary-row::after {
    content: "";
    width: 0.4rem;
    height: 0.4rem;
    flex: none;
    border-right: 1px solid currentColor;
    border-bottom: 1px solid currentColor;
    transform: translateY(0.1rem) rotate(225deg);
  }
  .content {
    margin-top: 12px;
  }
  h3 {
    margin: 0;
    color: rgb(250 250 250 / 0.9);
    font-size: 13.5px;
    font-weight: 600;
    line-height: 1;
    letter-spacing: -0.01em;
  }
  .content > p {
    margin-top: 4px;
    color: var(--pd-muted-fg);
    font-size: 14.5px;
    line-height: 1.6;
  }
  .content > p + .alternatives {
    margin-top: 16px;
  }
  ul {
    margin: 8px 0 0;
    padding-left: 12px;
    color: var(--pd-muted-fg);
    font-size: 14.5px;
    line-height: 1.6;
    list-style: disc outside;
  }
  li::marker {
    color: var(--pd-muted-fg);
  }
  li + li {
    margin-top: 6px;
  }
  li strong {
    display: inline-flex;
    padding: 2px 6px;
    border: 1px solid rgb(39 39 42 / 0.7);
    border-radius: 6px;
    vertical-align: middle;
    background: rgb(39 39 42 / 0.7);
    color: var(--pd-muted-fg);
    font-size: 12px;
    font-weight: 500;
    line-height: 1;
  }
  .expanded .card {
    position: relative;
    inset: auto;
    padding: 20px 24px;
  }
  @container (min-width: 300px) and (max-width: 420px) {
    .card {
      top: 20px;
    }
  }
  @container (max-width: 420px) {
    .expanded .card {
      padding: 16px 16px 18px;
    }
  }
</style>
