<script lang="ts">
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import type { LabStack } from "./types";
  import PrimitiveStoryFrame from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import { DIRECT, WAITING } from "./labFixtures";
  import StackCard from "./StackCard.svelte";
  import StackList from "./StackList.svelte";
  import {
    AGENT_APPROVAL,
    AGENT_CHANGES,
    AGENT_FAILED,
    APP_ASSIGNED,
    CALL_RECAP,
    CALL_SOON_STACK,
    DECISION,
    INTEGRATION,
    PROMISE_MINE,
    PROMISE_THEIRS,
  } from "./sourceFixtures";

  interface Props {
    theme?: StoryTheme;
  }

  const { theme }: Props = $props();

  const SUBJECTS = [
    { label: "Agent chat: approval", stack: AGENT_APPROVAL },
    { label: "Agent chat: finished with changes", stack: AGENT_CHANGES },
    { label: "Agent chat: failed", stack: AGENT_FAILED },
    { label: "Conversation", stack: WAITING },
    { label: "Direct message", stack: DIRECT },
    { label: "Call: starting soon", stack: CALL_SOON_STACK },
    { label: "Call: recap ready", stack: CALL_RECAP },
    { label: "Decision", stack: DECISION },
    { label: "App stream", stack: APP_ASSIGNED },
    { label: "Integration", stack: INTEGRATION },
    { label: "Promise: yours", stack: PROMISE_MINE },
    { label: "Promise: theirs", stack: PROMISE_THEIRS },
  ];

  const states = (stack: LabStack) => [
    { label: "Collapsed", stack, expanded: false },
    { label: "Expanded", stack, expanded: true },
    { label: "Read", stack: { ...stack, state: "seen" as const, newCount: 0 }, expanded: false },
    {
      label: "Snoozed",
      stack: { ...stack, state: "snoozed" as const, snoozedUntil: "tomorrow at 9:00" },
      expanded: false,
    },
    { label: "Done", stack: { ...stack, state: "done" as const }, expanded: false },
  ];
</script>

<PrimitiveStoryFrame {theme} width="main" class="mx-auto">
  <div class="flex flex-col gap-12 px-4">
    {#each SUBJECTS as subject (subject.label)}
      <section class="@container/subject flex flex-col gap-3">
        <h2 class="text-[13px] font-semibold text-foreground">{subject.label}</h2>
        <div class="grid items-start gap-4 @[60rem]/subject:grid-cols-2">
          {#each states(subject.stack) as cell (cell.label)}
            <div class="flex flex-col gap-1.5">
              <p class="text-[11px] font-medium text-muted-foreground">{cell.label}</p>
              <StackCard stack={cell.stack} expanded={cell.expanded} />
            </div>
          {/each}
          <div class="flex flex-col gap-1.5">
            <p class="text-[11px] font-medium text-muted-foreground">Compact, in a list</p>
            <StackList stacks={[subject.stack]} />
          </div>
        </div>
      </section>
    {/each}
  </div>
</PrimitiveStoryFrame>
