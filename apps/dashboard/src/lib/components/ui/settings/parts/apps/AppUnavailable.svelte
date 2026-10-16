<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { resolve } from "$app/paths";
  import { navigateWithinSettings } from "$lib/components/ui/settings/settingsNavigation";

  interface Props {
    kind: "error" | "notFound";
    onRetry?: () => void;
  }

  const { kind, onRetry }: Props = $props();

  const appsHref = resolve("/settings/developer/apps");
</script>

<div
  class="flex min-h-48 flex-col items-center justify-center rounded-xl border border-muted-foreground/20 px-6 py-10 text-center"
  role={kind === "error" ? "alert" : "status"}
>
  {#if kind === "error"}
    <h2 class="text-sm font-medium">{m.apps_detail_load_failed()}</h2>
    <p class="mt-1 text-[13px] text-muted-foreground">
      {m.common_feedback_check_connection_then_try_again()}
    </p>
    {#if onRetry}
      <Button class="mt-4 h-8 rounded-full px-3 text-[13px]" variant="outline" onclick={onRetry}>
        {m.common_actions_try_again()}
      </Button>
    {/if}
  {:else}
    <h2 class="text-sm font-medium">{m.apps_detail_not_found_title()}</h2>
    <p class="mt-1 max-w-sm text-[13px] text-muted-foreground">
      {m.apps_detail_not_found_description()}
    </p>
    <a
      href={appsHref}
      onclick={(event) => navigateWithinSettings(event, appsHref)}
      class="mt-4 inline-flex h-8 items-center rounded-full border px-3 text-[13px] font-medium transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {m.apps_detail_back_to_apps()}
    </a>
  {/if}
</div>
