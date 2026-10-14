<script lang="ts">
  import BotIcon from "@lucide/svelte/icons/bot";
  import Brain from "@lucide/svelte/icons/brain";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import Variable from "@lucide/svelte/icons/variable";
  import Workflow from "@lucide/svelte/icons/workflow";
  import { m } from "@reintersect/copy/messages";
  import { CIRCLE_AGENT_FLAG } from "@reintersect/effect/schema";
  import { mutators, queries } from "@reintersect/zero";
  import { navigateWithinSettings } from "$lib/components/ui/settings/settingsNavigation";
  import { useZeroMutation, useZeroQuery } from "$lib/components/zero";
  import { useAgentMemoryFeature, useFeatureFlag } from "$lib/hooks";
  import { useAgentNoun } from "$lib/preferences";
  import { useSettingsRoutePrefetch } from "$lib/prefetches/settings/useSettingsRoutePrefetch.svelte";
  import { createRouteIntent } from "$lib/prefetches/slotIntent.svelte";
  import AgentInitiationsSetting from "./AgentInitiationsSetting.svelte";
  import CircleAgentModelSetting from "./CircleAgentModelSetting.svelte";
  import CurrentConnections from "./CurrentConnections.svelte";
  import LimitScheduleSetting from "./LimitScheduleSetting.svelte";

  const CONNECTIONS_HREF = "/settings/agents/connectors";
  const ENVIRONMENT_VARIABLES_HREF = "/settings/agents/env-vars";
  const MEMORY_HREF = "/settings/agents/memory";

  const agentNoun = useAgentNoun();
  const memoryFeature = useAgentMemoryFeature();
  const circleAgentFlag = useFeatureFlag(
    () => CIRCLE_AGENT_FLAG,
    () => ({ inDevValue: true, fallbackValue: false }),
  );
  const meMemberQuery = useZeroQuery(() => queries.people.meMember());
  const setInitiationsEnabled = useZeroMutation(() => ({
    mutator: mutators.member.setAgentInitiationsEnabled,
    errorMessage: m.settings_agents_overview_save_setting_failed(),
  }));
  const linkIntent = createRouteIntent();

  useSettingsRoutePrefetch(() => ({ href: linkIntent.target }));
</script>

<section class="mx-auto w-full max-w-[704px] px-4 pb-24 pt-6 sm:px-10 lg:pt-11">
  <header class="mb-8">
    <div class="flex items-start justify-between gap-4">
      <div class="min-w-0 space-y-1">
        <div class="flex min-w-0 items-center gap-2.5">
          <BotIcon class="size-6 shrink-0 text-muted-foreground" />
          <h1 class="truncate text-xl font-semibold tracking-[-0.02em]">{agentNoun.titlePlural}</h1>
        </div>
        <p class="text-[13px] text-muted-foreground sm:text-[13.5px]">
          {m.settings_agents_overview_description()}
        </p>
      </div>
    </div>
  </header>

  <CurrentConnections />

  <nav
    aria-label={m.common_labels_noun_settings({ nounTitlePlural: agentNoun.titlePlural })}
    class="overflow-hidden rounded-xl border border-muted-foreground/20"
  >
    <a
      href={CONNECTIONS_HREF}
      onclick={(event) => navigateWithinSettings(event, CONNECTIONS_HREF)}
      class="group flex items-center gap-3.5 px-4 py-4 transition-colors hover:bg-accent/40 focus-visible:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset sm:px-5"
    >
      <Workflow
        class="size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-foreground group-focus-visible:text-foreground"
        strokeWidth={1.75}
      />
      <span class="min-w-0 flex-1">
        <span class="block text-sm font-medium">{m.common_labels_connectors()}</span>
        <span class="mt-px block truncate text-[13px] text-muted-foreground">
          {m.settings_agents_overview_connectors_description({ nounPlural: agentNoun.lowerPlural })}
        </span>
      </span>
      <ChevronRight
        class="size-3.5 shrink-0 text-muted-foreground/70 transition-colors group-hover:text-foreground group-focus-visible:text-foreground"
      />
    </a>
    <a
      href={ENVIRONMENT_VARIABLES_HREF}
      onclick={(event) => navigateWithinSettings(event, ENVIRONMENT_VARIABLES_HREF)}
      {@attach linkIntent.attach(ENVIRONMENT_VARIABLES_HREF)}
      class="group flex items-center gap-3.5 border-t px-4 py-4 transition-colors hover:bg-accent/40 focus-visible:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset sm:px-5"
    >
      <Variable
        class="size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-foreground group-focus-visible:text-foreground"
        strokeWidth={1.75}
      />
      <span class="min-w-0 flex-1">
        <span class="block text-sm font-medium">{m.common_labels_environment_variables()}</span>
        <span class="mt-px block truncate text-[13px] text-muted-foreground">
          {m.settings_agents_overview_env_vars_description({ nounPlural: agentNoun.lowerPlural })}
        </span>
      </span>
      <ChevronRight
        class="size-3.5 shrink-0 text-muted-foreground/70 transition-colors group-hover:text-foreground group-focus-visible:text-foreground"
      />
    </a>
    {#if memoryFeature.current}
      <a
        href={MEMORY_HREF}
        onclick={(event) => navigateWithinSettings(event, MEMORY_HREF)}
        {@attach linkIntent.attach(MEMORY_HREF)}
        class="group flex items-center gap-3.5 border-t px-4 py-4 transition-colors hover:bg-accent/40 focus-visible:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset sm:px-5"
      >
        <Brain
          class="size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-foreground group-focus-visible:text-foreground"
          strokeWidth={1.75}
        />
        <span class="min-w-0 flex-1">
          <span class="block text-sm font-medium">{m.common_labels_memory()}</span>
          <span class="mt-px block truncate text-[13px] text-muted-foreground">
            {m.settings_agents_overview_memory_description()}
          </span>
        </span>
        <ChevronRight
          class="size-3.5 shrink-0 text-muted-foreground/70 transition-colors group-hover:text-foreground group-focus-visible:text-foreground"
        />
      </a>
    {/if}
  </nav>

  <AgentInitiationsSetting
    enabled={meMemberQuery.current?.agentInitiationsEnabled}
    pending={setInitiationsEnabled.isPending}
    onChange={(enabled) => void setInitiationsEnabled.mutate({ enabled })}
  />

  {#if circleAgentFlag.flagValue}
    <CircleAgentModelSetting />
  {/if}

  <LimitScheduleSetting />
</section>
