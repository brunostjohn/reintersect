<script lang="ts">
  import type { ConversationTask } from "$lib/components/agents/activity/types";
  import type { HarnessAgentTarget } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { Option } from "effect";
  import {
    taskActions,
    useActivityNavigation,
  } from "$lib/components/agents/activity/activityNavigation";
  import TaskActions from "$lib/components/agents/activity/TaskActions.svelte";
  import { taskName } from "$lib/components/agents/activity/taskKind";
  import { agentStatusLabel } from "./agentCallActivity";

  interface ListedAgent {
    readonly target: HarnessAgentTarget;
    readonly task: ConversationTask | undefined;
  }

  interface Props {
    agents: ReadonlyArray<ListedAgent>;
    truncated: boolean;
  }

  const { agents, truncated }: Props = $props();

  const navigation = useActivityNavigation();

  const rows = $derived(
    agents.map(({ target, task }, index) => ({
      key: target.agentIds.join(" "),
      name:
        task === undefined
          ? m.agents_activity_agent_call_unnamed({ number: index + 1 })
          : taskName(task),
      status: Option.getOrUndefined(agentStatusLabel(target.status)),
      reply: target.reply?.trim() ?? "",
      actions: task === undefined ? [] : taskActions({ navigation, task }),
    })),
  );
</script>

<ul class="space-y-2.5" data-agent-call-agents>
  {#each rows as row (row.key)}
    <li class="flex min-w-0 items-start justify-between gap-3" data-agent-call-agent>
      <div class="min-w-0 flex-1">
        <p class="flex min-w-0 items-baseline gap-1.5 text-[13px] leading-5">
          <span class="text-foreground/90 truncate" title={row.name}>{row.name}</span>
          {#if row.status}
            <span class="text-muted-foreground/80 shrink-0 text-xs" data-agent-status>
              {row.status}
            </span>
          {/if}
        </p>
        {#if row.reply}
          <p
            class="text-muted-foreground line-clamp-3 text-xs leading-5 break-words whitespace-pre-line"
          >
            {row.reply}
          </p>
        {/if}
      </div>

      <TaskActions actions={row.actions} name={row.name} />
    </li>
  {/each}
</ul>

{#if truncated}
  <p class="text-muted-foreground mt-2 text-xs">{m.agents_activity_agent_call_more()}</p>
{/if}
