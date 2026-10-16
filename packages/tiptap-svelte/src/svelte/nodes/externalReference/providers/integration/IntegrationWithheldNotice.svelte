<script lang="ts">
  import type { IntegrationWithheldAccess } from "./types";
  import Lock from "@lucide/svelte/icons/lock";
  import SearchX from "@lucide/svelte/icons/search-x";
  import Unplug from "@lucide/svelte/icons/unplug";
  import { m } from "@reintersect/copy/messages";
  import { useExternalReferenceAdapter } from "#svelte/nodes/externalReference/adapter.ts";

  interface Props {
    access: IntegrationWithheldAccess;
    noun: string;
    appName: string | undefined;
  }

  const { access, noun, appName }: Props = $props();

  const NOTICE_ICONS = { notFound: SearchX, forbidden: Lock, unauthorized: Unplug };

  const adapter = useExternalReferenceAdapter();

  const Icon = $derived(NOTICE_ICONS[access]);
  const settingsHref = $derived(
    access === "unauthorized" ? adapter?.settingsHref("integration") : undefined,
  );
  const message = $derived.by(() => {
    if (access === "notFound") return m.integration_references_not_found({ noun });
    if (access === "forbidden") return m.integration_references_forbidden({ noun });

    return m.integration_references_unauthorized({
      app: appName ?? m.integration_references_app_fallback(),
    });
  });
</script>

<div
  class="flex min-w-0 items-start gap-2 text-[13px] leading-[1.45] text-muted-foreground"
  data-integration-withheld={access}
>
  <span class="flex h-[1lh] shrink-0 items-center">
    <Icon class="size-3.5" aria-hidden="true" />
  </span>
  <div class="min-w-0 space-y-1">
    <p>{message}</p>
    {#if settingsHref}
      <a
        class="relative underline underline-offset-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
        href={settingsHref}
        target="_blank"
        rel="noopener noreferrer"
        ><!-- biome-ignore format: a line break here renders a visible space before the sr-only hint -->{m.integration_references_unauthorized_settings()}<span
          class="sr-only"
        >
          {m.common_a11y_opens_in_new_tab()}</span
        ></a
      >
    {:else if access === "unauthorized"}
      <p>{m.integration_references_unauthorized_admin()}</p>
    {/if}
  </div>
</div>
