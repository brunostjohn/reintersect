<script lang="ts">
  import type { FeatureArtProps } from "$lib/components/homepage/feature-types";
  import GitHubIcon from "./GitHubIcon.svelte";
  import LinearIcon from "./LinearIcon.svelte";

  const { expanded }: FeatureArtProps = $props();
</script>

<div class={["scene", { expanded }]}>
  <h3>Integrations</h3>
  <p class="lede">Apps Reintersect can use across your workspace.</p>
  <div class="card">
    <div class="row">
      <GitHubIcon class="size-6 shrink-0" />
      <div class="body">
        <span class="name">GitHub</span>
        <p class="summary ft-shimmer">Connected</p>
      </div>
      <div class="actions"><span class="quiet">Disconnect</span></div>
    </div>
    <div class="divider"></div>
    <div class="row">
      <LinearIcon class="size-6 shrink-0" />
      <div class="body">
        <span class="name">Linear</span>
        <p class="summary ft-shimmer" style:--replay-delay="320ms">
          Issues show up in conversations, and action items from decisions become Linear tasks.
        </p>
      </div>
      <div class="actions">
        <span class="install ft-pulse" style:--replay-delay="480ms">Install</span>
      </div>
    </div>
  </div>
</div>

<style>
  .scene {
    position: absolute;
    inset: 0;
  }
  .expanded {
    position: relative;
  }
  h3 {
    position: absolute;
    top: 18px;
    left: 16px;
    font-size: 20px;
    font-weight: 600;
    line-height: 28px;
    letter-spacing: -0.02em;
    white-space: nowrap;
  }
  .lede {
    position: absolute;
    top: 50px;
    left: 16px;
    color: var(--pd-muted-fg);
    font-size: 13px;
    line-height: 20px;
    white-space: nowrap;
  }
  .card {
    position: absolute;
    top: 88px;
    right: -400px;
    left: 16px;
    overflow: hidden;
    border: 1px solid rgb(161 161 170 / 0.2);
    border-radius: 12px;
  }
  .row {
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 16px 20px;
  }
  .body {
    min-width: 0;
    flex: 1;
  }
  .name {
    display: block;
    font-size: 14px;
    font-weight: 500;
    line-height: 20px;
    white-space: nowrap;
  }
  .summary {
    margin-top: 2px;
    color: var(--pd-muted-fg);
    font-size: 13px;
    line-height: 20px;
  }
  .divider {
    height: 1px;
    background: rgb(39 39 42 / 0.7);
  }
  .actions {
    display: flex;
    height: 32px;
    flex-shrink: 0;
    align-items: center;
    justify-content: flex-end;
    gap: 8px;
  }
  .quiet,
  .install {
    display: inline-flex;
    height: 32px;
    align-items: center;
    padding: 0 12px;
    border-radius: 999px;
    font-size: 13px;
    font-weight: 500;
    white-space: nowrap;
  }
  .quiet {
    color: var(--pd-muted-fg);
  }
  .install {
    border: 1px solid var(--pd-border);
    background: var(--pd-bg);
  }
  .expanded h3 {
    position: relative;
    inset: auto;
  }
  .expanded .lede {
    position: relative;
    inset: auto;
    margin-top: 4px;
    white-space: normal;
  }
  .expanded .card {
    position: relative;
    inset: auto;
    width: auto;
    margin-top: 16px;
  }
  @container (max-width: 460px) {
    .expanded .row {
      flex-wrap: wrap;
      padding: 14px 16px;
      row-gap: 8px;
    }
    .expanded .body {
      flex: 1 1 120px;
    }
    .expanded .actions {
      flex-basis: 100%;
    }
  }
</style>
