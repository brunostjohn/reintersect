<script lang="ts">
  import BotIcon from "@lucide/svelte/icons/bot";
  import Brain from "@lucide/svelte/icons/brain";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import FolderGit2 from "@lucide/svelte/icons/folder-git-2";
  import Variable from "@lucide/svelte/icons/variable";
  import Workflow from "@lucide/svelte/icons/workflow";
  import { navigateWithinSettings } from "$lib/components/ui/settings/settingsNavigation";
  import { useFeatureFlag, useMemoryExtrasFeature } from "$lib/hooks";
  import { useAgentNoun } from "$lib/preferences";

  const CONNECTORS_HREF = "/settings/workspace/agents/connectors";
  const MEMORY_HREF = "/settings/workspace/agents/memory";
  const REPOSITORIES_HREF = "/settings/workspace/agents/repositories";
  const ENVIRONMENT_VARIABLES_HREF = "/settings/workspace/agents/env-vars";

  const agentNoun = useAgentNoun();
  const extras = useMemoryExtrasFeature();
  const agentsFlag = useFeatureFlag(
    () => "agents",
    () => ({ inDevValue: true, fallbackValue: false }),
  );
</script>

<section class="mx-auto w-full max-w-[704px] px-4 pb-24 pt-6 sm:px-10 lg:pt-11">
  <header class="mb-8">
    <div class="flex min-w-0 items-center gap-2.5">
      <BotIcon class="size-6 shrink-0 text-muted-foreground" />
      <h1 class="truncate text-xl font-semibold tracking-[-0.02em]">{agentNoun.titlePlural}</h1>
    </div>
    <p class="mt-1 text-[13px] text-muted-foreground sm:text-[13.5px]">
      Configure the tools and private defaults available across this workspace.
    </p>
  </header>

  <nav
    aria-label="Workspace {agentNoun.titlePlural} settings"
    class="overflow-hidden rounded-xl border border-muted-foreground/20"
  >
    <a
      href={CONNECTORS_HREF}
      onclick={(event) => navigateWithinSettings(event, CONNECTORS_HREF)}
      class="group flex items-center gap-3.5 px-4 py-4 transition-colors hover:bg-accent/40 focus-visible:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset sm:px-5"
    >
      <Workflow
        class="size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-foreground group-focus-visible:text-foreground"
        strokeWidth={1.75}
      />
      <span class="min-w-0 flex-1">
        <span class="block text-sm font-medium">Connectors</span>
        <span class="mt-px block truncate text-[13px] text-muted-foreground">
          Manage apps {agentNoun.lowerPlural} can use for everyone here.
        </span>
      </span>
      <ChevronRight class="size-3.5 shrink-0 text-muted-foreground/70" />
    </a>
    {#if extras.current}
      <a
        href={MEMORY_HREF}
        onclick={(event) => navigateWithinSettings(event, MEMORY_HREF)}
        class="group flex items-center gap-3.5 border-t px-4 py-4 transition-colors hover:bg-accent/40 focus-visible:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset sm:px-5"
      >
        <Brain
          class="size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-foreground group-focus-visible:text-foreground"
          strokeWidth={1.75}
        />
        <span class="min-w-0 flex-1">
          <span class="block text-sm font-medium">Memory</span>
          <span class="mt-px block truncate text-[13px] text-muted-foreground">
            What {agentNoun.lowerPlural} remember about this workspace and its repositories.
          </span>
        </span>
        <ChevronRight class="size-3.5 shrink-0 text-muted-foreground/70" />
      </a>
      <a
        href={REPOSITORIES_HREF}
        onclick={(event) => navigateWithinSettings(event, REPOSITORIES_HREF)}
        class="group flex items-center gap-3.5 border-t px-4 py-4 transition-colors hover:bg-accent/40 focus-visible:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset sm:px-5"
      >
        <FolderGit2
          class="size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-foreground group-focus-visible:text-foreground"
          strokeWidth={1.75}
        />
        <span class="min-w-0 flex-1">
          <span class="block text-sm font-medium">Repositories</span>
          <span class="mt-px block truncate text-[13px] text-muted-foreground">
            Every repository {agentNoun.lowerPlural} can work in, and where it is linked.
          </span>
        </span>
        <ChevronRight class="size-3.5 shrink-0 text-muted-foreground/70" />
      </a>
    {/if}
    {#if agentsFlag.flagValue}
      <a
        href={ENVIRONMENT_VARIABLES_HREF}
        onclick={(event) => navigateWithinSettings(event, ENVIRONMENT_VARIABLES_HREF)}
        class="group flex items-center gap-3.5 border-t px-4 py-4 transition-colors hover:bg-accent/40 focus-visible:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset sm:px-5"
      >
        <Variable
          class="size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-foreground group-focus-visible:text-foreground"
          strokeWidth={1.75}
        />
        <span class="min-w-0 flex-1">
          <span class="block text-sm font-medium">Environment variables</span>
          <span class="mt-px block truncate text-[13px] text-muted-foreground">
            Encrypted values {agentNoun.lowerPlural} can use for everyone here.
          </span>
        </span>
        <ChevronRight class="size-3.5 shrink-0 text-muted-foreground/70" />
      </a>
    {/if}
  </nav>
</section>
