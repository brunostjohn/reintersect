<script lang="ts">
  import type { Snippet } from "svelte";
  import SettingsPageShell from "$lib/components/ui/settings/parts/SettingsPageShell.svelte";

  interface Props {
    title?: string;
    description?: string;
    actions?: Snippet;
    children?: Snippet;
    wide?: boolean;
  }

  const { title, description, actions, children, wide = false }: Props = $props();
</script>

<SettingsPageShell {title} {description} {actions} {wide}>
  <div class="space-y-6">{@render children?.()}</div>
</SettingsPageShell>
