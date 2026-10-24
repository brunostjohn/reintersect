<script module lang="ts">
  import type { CircleAgentLevel } from "@reintersect/effect/schema";
  import { m } from "@reintersect/copy/messages";

  const WORKSPACE_AGENTS_HREF = "/settings/workspace/agents";
  const MEMBER_AGENTS_HREF = "/settings/agents";

  const LEVEL_LABEL: Record<CircleAgentLevel, () => string> = {
    mentions: m.circle_agent_notepad_level_mentions,
    low: m.circle_agent_notepad_level_low,
    medium: m.circle_agent_notepad_level_medium,
    high: m.circle_agent_notepad_level_high,
  };

  const LEVEL_HINT: Record<CircleAgentLevel, () => string> = {
    mentions: m.circle_agent_notepad_level_mentions_hint,
    low: m.circle_agent_notepad_level_low_hint,
    medium: m.circle_agent_notepad_level_medium_hint,
    high: m.circle_agent_notepad_level_high_hint,
  };
</script>

<script lang="ts">
  import type { CircleAgentLevelInput } from "./types";
  import {
    CIRCLE_AGENT_LEVELS,
    CircleAgentLevelSchema,
    effectiveCircleAgentLevel,
  } from "@reintersect/effect/schema";
  import { ToggleGroup } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { Schema } from "effect";
  import { useZeroMutation } from "$lib/components/zero";
  import { useOrgPermissions } from "$lib/hooks";

  interface Props {
    teamId: string;
    level: CircleAgentLevelInput;
    canEdit: boolean;
    needsSubscription: boolean;
    onSettingsLink: (event: MouseEvent, href: string) => void;
  }

  const { teamId, level, canEdit, needsSubscription, onSettingsLink }: Props = $props();

  const id = $props.id();
  const orgPermissions = useOrgPermissions();
  const setLevel = useZeroMutation(() => ({
    mutator: mutators.team.setCircleAgentLevel,
    errorMessage: m.circle_agent_notepad_level_save_failed(),
  }));

  const locked = $derived(level.external || level.connected);
  const current = $derived(effectiveCircleAgentLevel(level));
  const editable = $derived(canEdit && !locked);
  const showsGap = $derived(needsSubscription && current !== "mentions");
  const subscriptionHref = $derived(
    orgPermissions.hasRole(["admin", "owner"]) ? WORKSPACE_AGENTS_HREF : MEMBER_AGENTS_HREF,
  );

  const choose = (value: string) => {
    if (!(editable && Schema.is(CircleAgentLevelSchema)(value)) || value === current) return;

    void setLevel.mutate({ teamId, level: value });
  };
</script>

<div class="flex flex-col gap-2" data-circle-agent-level={current}>
  <p id="{id}-label" class="text-sm font-medium leading-5 text-foreground">
    {m.circle_agent_notepad_level_label()}
  </p>

  <ToggleGroup.Root
    type="single"
    bind:value={() => current, choose}
    disabled={!editable}
    aria-labelledby="{id}-label"
    aria-describedby="{id}-hint"
    class="grid w-full grid-cols-4 gap-0.5 rounded-lg bg-muted/[0.72] p-0.5"
  >
    {#each CIRCLE_AGENT_LEVELS as option (option)}
      <ToggleGroup.Item
        value={option}
        class="h-7 min-w-0 rounded-md border border-transparent px-1.5 text-[13px] font-medium text-muted-foreground hover:bg-transparent hover:text-foreground focus-visible:ring-offset-0 disabled:cursor-default disabled:opacity-100 disabled:hover:text-muted-foreground data-[state=on]:border-border/70 data-[state=on]:bg-background data-[state=on]:text-foreground disabled:data-[state=on]:hover:text-foreground dark:data-[state=on]:bg-muted-foreground/25"
      >
        <span class="truncate">{LEVEL_LABEL[option]()}</span>
      </ToggleGroup.Item>
    {/each}
  </ToggleGroup.Root>

  <div id="{id}-hint" class="flex flex-col gap-1 text-[13px] leading-5 text-muted-foreground">
    <p class="text-pretty">{LEVEL_HINT[current]()}</p>
    {#if locked}
      <p class="text-pretty">{m.circle_agent_notepad_level_external_only()}</p>
    {:else if !canEdit}
      <p class="text-pretty">{m.circle_agent_notepad_level_admins_only()}</p>
    {/if}
    {#if showsGap}
      <p class="text-pretty" data-circle-agent-subscription-gap="">
        {m.circle_agent_notepad_level_needs_subscription()}
        <a
          href={subscriptionHref}
          class="rounded-sm font-medium text-foreground/80 underline-offset-4 transition-colors hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onclick={(event) => onSettingsLink(event, subscriptionHref)}
        >
          {m.circle_agent_notepad_level_add_subscription()}
        </a>
      </p>
    {/if}
  </div>
</div>
