<script lang="ts">
  import type { FeatureArtProps } from "$lib/components/homepage/feature-types";
  import { DECISION_TITLE, LEO } from "$lib/components/homepage/product/fixtures";
  import PersonAvatar from "$lib/components/homepage/product/PersonAvatar.svelte";
  import Icon from "$lib/components/Icon.svelte";

  const { expanded }: FeatureArtProps = $props();
</script>

<div class={["scene", { expanded }]}>
  <div class="chain">
    <div class="step has-next">
      <span class="icon"><Icon id="message-circle-reply" size={16} /></span>
      <span class="body">
        <span class="label">Source</span>
        <span class="line ft-shimmer">Sam’s post: after the board, under 15%.</span>
      </span>
    </div>
    <div class="step has-next">
      <span class="icon"><Icon id="gavel" size={16} /></span>
      <span class="body">
        <span class="label">Decision</span>
        <span class="line lead ft-shimmer" style:--replay-delay="220ms">
          <span class="prefix">Decision:</span> {DECISION_TITLE}.
        </span>
      </span>
    </div>
    <div class="step">
      <span class="icon"><Icon id="list-todo" size={16} /></span>
      <span class="body">
        <span class="label">Task</span>
        <span class="owned">
          <span class="line ft-shimmer" style:--replay-delay="440ms">
            <span class="prefix">Task:</span>
            Redesign the checklist card for three steps.
          </span>
          <PersonAvatar person={LEO} class="size-4 shrink-0" />
        </span>
      </span>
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
  .chain {
    position: absolute;
    top: 32px;
    right: -320px;
    left: 20px;
    color: var(--pd-muted-fg);
    font-size: 14px;
    line-height: 20px;
  }
  .step {
    position: relative;
    display: grid;
    grid-template-columns: 1rem minmax(0, 1fr);
    align-items: start;
    column-gap: 12px;
  }
  .has-next {
    padding-bottom: 12px;
  }
  .has-next::after {
    content: "";
    position: absolute;
    top: 20px;
    bottom: 0;
    left: 8px;
    width: 1px;
    transform: translateX(-50%);
    background: rgb(159 159 169 / 0.3);
  }
  .icon {
    display: inline-flex;
    width: 16px;
    height: 20px;
    align-items: center;
    justify-content: center;
  }
  .body {
    display: flex;
    min-width: 0;
    flex-direction: column;
    gap: 4px;
  }
  .owned {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }
  .line {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .lead {
    color: rgb(250 250 250 / 0.9);
  }
  .label {
    display: none;
    color: var(--pd-muted-fg);
    font-size: 11px;
    font-weight: 600;
    line-height: 1;
    letter-spacing: 0.09em;
    text-transform: uppercase;
  }
  .expanded .chain {
    position: relative;
    inset: auto;
  }
  .expanded .line {
    overflow: visible;
    white-space: normal;
  }
  .expanded .owned {
    align-items: flex-start;
  }
  @container (min-width: 300px) {
    .label {
      display: block;
    }
    .prefix {
      display: none;
    }
    .has-next::after {
      top: 35px;
      bottom: -15px;
    }
    .icon {
      margin-top: 15px;
    }
    .scene:not(.expanded) .chain {
      top: 28px;
    }
  }
</style>
