<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  import { LEO, SAM } from "./fixtures";
  import PersonAvatar from "./PersonAvatar.svelte";
</script>

<div class="demo-rich-details">
  <div class="demo-rich-mentions">
    {#each [LEO, SAM] as person (person.id)}
      <span class="demo-person-mention">
        <PersonAvatar {person} class="size-3.5 shrink-0" />
        {person.name}
      </span>
    {/each}
    what am I missing?
  </div>
  <div class="demo-file-block">
    <div class="demo-file-body">
      <Icon id="file-text" size={16} />
      <div><span>new-workspaces-w32.csv</span><small>18 KB</small></div>
      <span class="demo-file-actions"
        ><Icon id="download" size={16} /><Icon id="link-2" size={16} /></span
      >
    </div>
  </div>
</div>

<style>
  .demo-rich-details {
    display: grid;
    gap: 12px;
    min-width: 0;
    font-size: 16px;
    line-height: 1.65;
  }
  .demo-rich-mentions {
    margin: 0;
  }
  .demo-person-mention {
    margin-right: 4px;
    display: inline-flex;
    height: 1lh;
    max-width: 100%;
    align-items: center;
    gap: 4px;
    border: 1px solid hsl(var(--border) / 0.8);
    border-radius: 6px;
    padding-inline: 6px;
    vertical-align: middle;
    background: hsl(var(--muted) / 0.8);
    color: hsl(var(--foreground) / 0.85);
  }
  .demo-file-block {
    width: 100%;
    max-width: 448px;
    padding: 0;
    line-height: 1;
  }
  .demo-file-body {
    display: flex;
    align-items: center;
    gap: 12px;
    border: 1px solid hsl(var(--border));
    border-radius: 8px;
    padding: 8px 12px;
    background: hsl(var(--muted) / 0.5);
  }
  .demo-file-body > :global(svg) {
    flex-shrink: 0;
    color: hsl(var(--muted-foreground));
  }
  .demo-file-body > div {
    display: flex;
    min-width: 0;
    flex: 1;
    flex-direction: column;
    gap: 2px;
  }
  .demo-file-body > div > span {
    overflow: hidden;
    font-size: 14px;
    line-height: 20px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .demo-file-body small {
    color: hsl(var(--muted-foreground));
    font-size: 12px;
    line-height: 16px;
  }
  .demo-file-actions {
    display: flex;
    flex-shrink: 0;
    gap: 4px;
    margin-left: auto;
    padding-left: 8px;
    color: hsl(var(--muted-foreground));
  }
  .demo-file-actions :global(svg) {
    box-sizing: content-box;
    padding: 6px;
  }
</style>
