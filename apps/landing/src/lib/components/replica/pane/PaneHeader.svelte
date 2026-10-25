<script module lang="ts">
  const ACTION_CLASS =
    "inline-flex h-7 items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-border/70 px-2 py-0 text-[13px] font-medium leading-5 text-foreground/80";

  const ROUND_BUTTON_CLASS =
    "inline-flex size-8 shrink-0 items-center justify-center rounded-full text-muted-foreground";
</script>

<script lang="ts">
  import type { StoryConversation, StoryDecision, StoryPerson, StoryPhase } from "$lib/story/types";
  import Icon from "$lib/components/Icon.svelte";
  import { PHASE_LABELS } from "$lib/components/replica/base/chrome";
  import PhaseGlyph from "$lib/components/replica/base/PhaseGlyph.svelte";
  import PaneFaces from "$lib/components/replica/pane/PaneFaces.svelte";

  interface Props {
    conversation: StoryConversation;
    phase: StoryPhase;
    decision: StoryDecision | null;
    people: readonly StoryPerson[];
    compact: boolean;
  }

  const { conversation, phase, decision, people, compact }: Props = $props();

  const decided = $derived(decision !== null && phase === "decided");
</script>

{#snippet decisionJump(label: string, className: string)}
  <span
    class={[
      "group -ms-1.5 flex h-7 min-w-0 items-center gap-1.5 rounded-md px-1.5 text-start text-[13px] leading-5",
      className,
    ]}
  >
    <Icon id="gavel" size={14} class="size-3.5 shrink-0 text-emerald-400" />
    <span class="max-w-48 shrink-0 truncate text-foreground/80">{label}</span>
    <span class="shrink-0 text-muted-foreground/60">·</span>
    <span class="min-w-0 truncate text-muted-foreground">{decision?.title}</span>
    <Icon id="chevron-right" size={14} class="size-3.5 shrink-0 text-muted-foreground" />
  </span>
{/snippet}

<header class="relative border-b border-border/70">
  <div class={["flex min-w-0 flex-col gap-1.5 pb-3 pt-2.5", compact ? "px-2" : "pl-4 pr-2"]}>
    <div class="flex min-w-0 items-center gap-2">
      {#if compact}
        <span class={ROUND_BUTTON_CLASS}><Icon id="chevron-down" size={16} class="size-4" /></span>
      {/if}

      <div class="min-w-0 flex-1">
        <div class="min-w-0">
          <span
            class="-mx-1.5 -my-1 block w-[calc(100%+0.75rem)] min-w-0 rounded-md px-1.5 py-1 text-start"
          >
            <span
              class="block min-w-0 max-w-full text-pretty text-[15px] font-semibold leading-5 text-primary [text-wrap:pretty]"
            >
              <span class="line-clamp-2">{conversation.title}</span>
            </span>
          </span>
        </div>
      </div>

      <div class="flex shrink-0">
        <span class={ROUND_BUTTON_CLASS}><Icon id="ellipsis" size={16} class="size-4" /></span>
      </div>

      {#if !compact}
        <span class={ROUND_BUTTON_CLASS}><Icon id="x" size={16} class="size-4" /></span>
      {/if}
    </div>

    <div class={["flex min-w-0 flex-col gap-2", compact ? "px-2" : "pr-2"]}>
      <div class="flex min-w-0 flex-col">
        <span
          class="block min-w-0 max-w-full text-pretty text-[13px] leading-5 text-muted-foreground"
        >
          <span>{conversation.whereItStands}</span>
        </span>
      </div>

      <div class="flex min-h-7 min-w-0 items-center gap-1">
        {#if decided}
          {@render decisionJump(PHASE_LABELS.decided, "")}
        {:else}
          <span
            class="inline-flex min-w-0 items-center gap-1.5 whitespace-nowrap rounded-sm text-[13px] leading-5 text-muted-foreground"
          >
            <PhaseGlyph {phase} size={14} />
            <span class="min-w-0 truncate">{PHASE_LABELS[phase]}</span>
          </span>
        {/if}
        <span
          class="inline-flex size-7 shrink-0 items-center justify-center rounded-full text-muted-foreground"
        >
          <Icon id="history" size={14} class="size-3.5" />
        </span>
        <PaneFaces {people} class="ms-auto" />
      </div>

      {#if decision !== null && !decided}
        {@render decisionJump("Decision", "max-w-full self-start")}
      {/if}

      <div class="flex min-w-0 flex-col">
        <div class="flex min-w-0 flex-wrap items-center gap-1.5">
          <span class={ACTION_CLASS}>
            <Icon id="gavel" size={14} class="!size-3.5" />
            {decision === null ? "Resolve" : "Update decision"}
          </span>
          <span class={ACTION_CLASS}>
            <Icon id="bot" size={14} class="!size-3.5" />
            Execute
          </span>
          <span class={ACTION_CLASS}>
            <Icon id="phone" size={14} class="!size-3.5" />
            Call
          </span>
        </div>
      </div>
    </div>
  </div>
</header>
