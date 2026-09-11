<script lang="ts">
  import type { FeatureArtProps } from "$lib/components/homepage/feature-types";
  import { MAYA } from "$lib/components/homepage/product/fixtures";
  import PersonAvatar from "$lib/components/homepage/product/PersonAvatar.svelte";

  const { expanded }: FeatureArtProps = $props();
</script>

<div class={["scene", { expanded }]}>
  <pre class="code ft-mono"><span class="line"
      >import &#123; <span class="tag">Heading, Paragraph, Bold</span> &#125; from <span class="str"
        >"@reintersect/sdk"</span
      >;</span
    ><span class="line"
      ><span class="tag">&lt;Heading&gt;</span>Three steps now<span class="tag"
        >&lt;/Heading&gt;</span
      ></span
    ><span class="line"><span class="tag">&lt;Paragraph&gt;</span></span><span class="line"
      >&nbsp;&nbsp;<span class="tag">&lt;Bold&gt;</span>Three steps.<span class="tag"
        >&lt;/Bold&gt;</span
      >&#123;" "&#125;</span
    ><span class="line">&nbsp;&nbsp;Connect, board, invite.</span><span class="line"
      ><span class="tag">&lt;/Paragraph&gt;</span></span
    ></pre>
  <article class="ft-fragment ft-hero rendered">
    <div class="author">
      <PersonAvatar person={MAYA} class="size-6 shrink-0" />
      <strong>{MAYA.name}</strong><time>now</time>
    </div>
    <div class="body">
      <h3 class="ft-shimmer" style:--replay-delay="200ms">Three steps now</h3>
      <p class="ft-shimmer" style:--replay-delay="380ms">
        <strong>Three steps.</strong>
        Connect, board, invite.
      </p>
    </div>
  </article>
</div>

<style>
  .scene {
    position: absolute;
    inset: 0;
  }
  .expanded {
    position: relative;
    display: flex;
    align-items: flex-start;
    gap: 16px;
  }
  .code {
    position: absolute;
    top: 44px;
    right: -400px;
    left: 20px;
    padding: 16px;
    border: 1px solid rgb(250 250 250 / 0.15);
    border-radius: 8px;
    background: rgb(39 39 42 / 0.7);
    font-size: 14px;
    line-height: 1.6;
    overflow: hidden;
    white-space: pre;
  }
  .line {
    display: block;
  }
  .tag {
    color: var(--ft-violet);
  }
  .str {
    color: var(--pd-muted-fg);
  }
  .rendered {
    top: 217px;
    left: 130px;
    width: 260px;
    padding: 16px;
  }
  .author {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .author strong {
    font-size: 14px;
    font-weight: 500;
    line-height: 1;
  }
  .author time {
    color: var(--pd-muted-fg);
    font-size: 12px;
    line-height: 16px;
  }
  .body {
    margin: 12px 0 4px;
  }
  h3 {
    font-size: 18px;
    font-weight: 600;
    line-height: 1.3;
  }
  .body p {
    margin-top: 8px;
    font-size: 16px;
    line-height: 1.65;
  }
  .expanded .code {
    position: relative;
    inset: auto;
    width: auto;
    flex: 1;
    min-width: 0;
    white-space: pre-wrap;
  }
  .expanded .rendered {
    position: relative;
    inset: auto;
    width: 220px;
    flex-shrink: 0;
  }
  @container (max-width: 520px) {
    .expanded {
      flex-direction: column;
    }
    .expanded .rendered {
      width: auto;
      align-self: stretch;
    }
  }
  @container (max-width: 340px) {
    .code {
      top: 20px;
      left: 16px;
    }
    .rendered {
      top: 193px;
      left: 88px;
      width: 250px;
    }
  }
</style>
