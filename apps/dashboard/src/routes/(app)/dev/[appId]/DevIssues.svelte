<script lang="ts">
  import type { PlaygroundIssue } from "./playgroundFailures";
  import DevAlert from "./DevAlert.svelte";

  interface Props {
    title: string;
    issues: ReadonlyArray<PlaygroundIssue>;
  }

  const { title, issues }: Props = $props();
</script>

<DevAlert {title}>
  <ul class="flex min-w-0 flex-col gap-2">
    {#each issues as issue, index (`${issue.path}:${index}`)}
      <li class="flex min-w-0 flex-col gap-0.5 text-xs leading-4">
        {#if issue.path}
          <code class="break-all font-mono text-foreground">{issue.path}</code>
        {/if}
        <span class="text-pretty text-muted-foreground">{issue.message}</span>
      </li>
    {/each}
  </ul>
</DevAlert>
