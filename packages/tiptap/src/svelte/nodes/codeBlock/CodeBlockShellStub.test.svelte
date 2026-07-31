<script lang="ts">
  // Replaces CodeBlockShell in CodeBlockView tests: the real shell pulls in @reintersect/ui,
  // which is irrelevant to the node-view teardown behavior under test.
  import type { Snippet } from "svelte";

  interface Props {
    language: string | null;
    lineCount: number;
    copyText: () => string;
    onLanguageChange?: (language: string | null) => void;
    forceExpand: boolean;
    children: Snippet;
  }

  const { forceExpand, children }: Props = $props();
</script>

<div data-testid="code-block-shell" data-force-expand={forceExpand}>
  {@render children()}
</div>
