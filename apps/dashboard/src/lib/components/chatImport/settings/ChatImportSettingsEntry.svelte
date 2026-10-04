<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { resolve } from "$app/paths";
  import { navigateWithinSettings } from "$lib/components/ui/settings/settingsNavigation";
  import { startImportCopy } from "./providerCopy";
  import { useImportProviders } from "./useImportProviders.svelte";

  const providers = useImportProviders();

  const importsPath = resolve("/settings/workspace/imports");

  const copy = $derived(startImportCopy(providers.available));
</script>

{#if providers.enabled}
  <div
    class="mt-6 flex max-w-2xl flex-col gap-3 rounded-xl border border-border/70 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-5"
  >
    <div class="flex min-w-0 flex-col gap-0.5">
      <p class="text-sm font-medium">{copy.title}</p>
      <p class="text-pretty text-[13px] text-muted-foreground">{copy.description}</p>
    </div>
    <Button
      variant="outline"
      size="sm"
      class="h-8 shrink-0 self-start rounded-md text-[13px] sm:self-auto"
      href={importsPath}
      onclick={(event: MouseEvent) => navigateWithinSettings(event, importsPath)}
    >
      {m.settings_imports_pointer_cta()}
    </Button>
  </div>
{/if}
