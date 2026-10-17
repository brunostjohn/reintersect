<script lang="ts">
  import type { BriefSentence } from "./labScenarioFixtures";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import CircleHelp from "@lucide/svelte/icons/circle-help";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { untrack } from "svelte";
  import { agentKindName } from "$lib/components/agents/composer/agentKind";
  import { FaceStack, MachineText } from "$lib/components/circleChat/primitives";
  import LabFace from "./LabFace.svelte";
  import { PRIMARY_LABELS } from "./reasons";
  import StackEventRow from "./StackEventRow.svelte";
  import SubjectGlyph from "./SubjectGlyph.svelte";

  interface Props {
    sentence: BriefSentence;
  }

  const { sentence }: Props = $props();

  let open = $state(untrack(() => !sentence.sure));

  const regionId = $derived(`${sentence.id}-sources`);
</script>

<article class="grid grid-cols-[16px_minmax(0,1fr)] gap-x-3 py-2.5">
  <span class="flex h-6 items-center justify-center">
    {#if sentence.sure}
      <SubjectGlyph subject={sentence.stack.subject} />
    {:else}
      <CircleHelp class="size-3.5 text-muted-foreground" aria-hidden="true" />
    {/if}
  </span>
  <div class="flex min-w-0 flex-col gap-1.5">
    {#if sentence.sure}
      <MachineText wrap class="text-sm leading-6 text-foreground/80">{sentence.text}</MachineText>
    {:else}
      <p class="text-sm leading-6 text-foreground/80">{sentence.text}</p>
      <p class="text-[13px] text-muted-foreground">{m.notifications_lab_brief_unsure()}</p>
    {/if}

    <div class="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
      <button
        type="button"
        class="flex h-6 items-center gap-1.5 rounded-md pe-1 transition-colors hover:text-foreground"
        aria-expanded={open}
        aria-controls={regionId}
        onclick={() => (open = !open)}
      >
        <FaceStack faces={sentence.people} key={(person) => person.id}>
          {#snippet face(person)}
            <LabFace {person} class="size-full" />
          {/snippet}
        </FaceStack>
        <span class="tabular-nums"
          >{m.notifications_lab_count_messages({ count: sentence.messages })}</span
        >
        <ChevronDown
          class={cn("size-3 transition-transform motion-reduce:transition-none", open && "rotate-180")}
          aria-hidden="true"
        />
      </button>
      <span aria-hidden="true">·</span>
      {#if sentence.circle}
        <span>{sentence.circle.emoji} {sentence.circle.name}</span>
      {:else if sentence.stack.subject.kind === "agentChat"}
        <span>{agentKindName(sentence.stack.subject.agent)}</span>
      {:else}
        <span>{m.notifications_lab_direct_label()}</span>
      {/if}
      {#if sentence.stack.primary && sentence.sure}
        <button
          type="button"
          class="ms-auto h-7 rounded-md border border-border/70 px-2.5 text-[13px] font-medium text-foreground/80 transition-colors hover:bg-muted/50 hover:text-foreground"
        >
          {PRIMARY_LABELS[sentence.stack.primary]()}
        </button>
      {/if}
    </div>

    {#if open}
      <ol id={regionId} class="rounded-lg border border-border/60 bg-muted/20 px-2.5 py-1">
        {#each sentence.stack.events as event (event.id)}
          <StackEventRow {event} />
        {/each}
      </ol>
    {/if}
  </div>
</article>
