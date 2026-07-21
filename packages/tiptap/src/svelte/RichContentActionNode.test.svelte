<script lang="ts">
  import Copy from "@lucide/svelte/icons/copy";
  import { useRichContentActions } from "./richContentActions";

  const contextActions = useRichContentActions(() => [
    {
      id: "test.copy",
      label: "Copy test content",
      icon: Copy,
      enabled: true,
      execute: () => undefined,
    },
  ]);
</script>

<div data-testid="action-root" {@attach contextActions}>
  <span data-testid="action-target">Target</span>
</div>
