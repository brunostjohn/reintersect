<script lang="ts">
  import type { LabStack } from "./types";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn } from "@reintersect/ui";
  import { FaceStack } from "$lib/components/circleChat/primitives";
  import LabFace from "./LabFace.svelte";
  import { moreLabel, PRIMARY_LABELS } from "./reasons";
  import StackActions from "./StackActions.svelte";

  interface Props {
    stack: LabStack;
    hiddenCount: number;
    expanded: boolean;
    regionId: string;
    ontoggle: () => void;
    ondone: () => void;
    onsnooze: () => void;
    onmute: () => void;
    onwhy: () => void;
  }

  const {
    stack,
    hiddenCount,
    expanded,
    regionId,
    ontoggle,
    ondone,
    onsnooze,
    onmute,
    onwhy,
  }: Props = $props();

  const faces = $derived(stack.people.slice(0, 3));
</script>

<div class="col-start-2 mt-2.5 flex flex-wrap items-center gap-x-1 gap-y-1.5">
  {#if stack.primary === "approve" && stack.state !== "snoozed"}
    <Button size="sm" class="h-7 whitespace-nowrap rounded-md px-2.5 text-[13px] font-medium">
      {PRIMARY_LABELS.approve()}
    </Button>
    <Button
      variant="ghost"
      size="sm"
      class="me-1 h-7 whitespace-nowrap rounded-md px-2.5 text-[13px] text-muted-foreground hover:text-foreground"
    >
      {m.notifications_lab_action_deny()}
    </Button>
  {:else if stack.primary && stack.state !== "snoozed"}
    <Button
      variant="outline"
      size="sm"
      class="me-1 h-7 whitespace-nowrap rounded-md border-border/70 px-2.5 text-[13px] font-medium text-foreground/80"
    >
      {PRIMARY_LABELS[stack.primary]()}
    </Button>
  {/if}

  {#if hiddenCount > 0}
    <button
      type="button"
      class="flex h-7 items-center gap-1.5 whitespace-nowrap rounded-md px-1.5 text-xs text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      aria-expanded={expanded}
      aria-controls={regionId}
      onclick={ontoggle}
    >
      <FaceStack {faces} key={(person) => person.id} overflow={stack.people.length - faces.length}>
        {#snippet face(person)}
          <LabFace {person} class="size-full" />
        {/snippet}
      </FaceStack>
      {#if expanded}
        <span>{m.notifications_lab_action_collapse()}</span>
      {:else}
        <span class="hidden @[26rem]/stack:inline">
          {moreLabel(stack.subject.kind, hiddenCount)}
        </span>
        <span class="@[26rem]/stack:hidden">
          {m.notifications_lab_action_expand_short({ count: hiddenCount })}
        </span>
      {/if}
      <ChevronDown
        class={cn(
          "size-3.5 transition-transform duration-200 motion-reduce:transition-none",
          expanded && "rotate-180",
        )}
        aria-hidden="true"
      />
    </button>
  {/if}

  <StackActions labelled class="ms-auto" {ondone} {onsnooze} {onmute} {onwhy} />
</div>
