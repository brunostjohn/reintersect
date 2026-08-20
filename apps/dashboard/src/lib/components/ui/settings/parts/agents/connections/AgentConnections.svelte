<script lang="ts">
  import ArrowLeft from "@lucide/svelte/icons/arrow-left";
  import { navigateWithinSettings } from "$lib/components/ui/settings/settingsNavigation";
  import { useAgentNoun } from "$lib/preferences";
  import ConnectionsList from "./ConnectionsList.svelte";

  const AGENTS_HREF = "/settings/agents";

  const agentNoun = useAgentNoun();
</script>

<section class="mx-auto w-full max-w-[704px] px-4 pb-24 pt-6 sm:px-10 lg:pt-11">
  <a
    href={AGENTS_HREF}
    onclick={(event) => navigateWithinSettings(event, AGENTS_HREF)}
    class="mb-6 hidden items-center gap-1.5 text-[13px] text-muted-foreground transition-colors hover:text-foreground lg:inline-flex"
  >
    <ArrowLeft class="size-3.5" />
    {agentNoun.titlePlural}
  </a>

  <header class="mb-8">
    <h1 class="truncate text-xl font-semibold tracking-[-0.02em]">Connections</h1>
    <p class="mt-1 text-[13px] text-muted-foreground sm:text-[13.5px]">
      Manage what your {agentNoun.lowerPlural} can access. Connected apps become available as tools
      during a conversation.
    </p>
  </header>

  <ConnectionsList />
</section>
