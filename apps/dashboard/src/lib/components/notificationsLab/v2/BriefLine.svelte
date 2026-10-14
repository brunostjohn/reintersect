<script lang="ts">
  import type { BriefSentence } from "$lib/components/notificationsLab/labScenarioFixtures";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import CircleHelp from "@lucide/svelte/icons/circle-help";
  import { m } from "@reintersect/copy/messages";
  import { Collapsible, cn } from "@reintersect/ui";
  import { untrack } from "svelte";
  import { FaceStack, MachineText } from "$lib/components/circleChat/primitives";
  import LabFace from "$lib/components/notificationsLab/LabFace.svelte";
  import StackEventRow from "$lib/components/notificationsLab/StackEventRow.svelte";
  import SubjectGlyph from "$lib/components/notificationsLab/SubjectGlyph.svelte";

  interface Props {
    sentence: BriefSentence;
  }

  const { sentence }: Props = $props();

  const GLYPH = "flex h-6 w-4 items-center justify-center";

  let open = $state(untrack(() => !sentence.sure));
  let toggled = $state(false);

  const people = $derived(sentence.people.filter((person) => person.kind === "person"));
  const toggle = (next: boolean) => {
    toggled = true;
    open = next;
  };
</script>

<Collapsible.Root {open} onOpenChange={toggle}>
  <article
    class="grid grid-cols-[16px_minmax(0,1fr)] gap-x-3 py-2.5"
    data-brief-line={sentence.id}
    data-line=""
  >
    <span class={GLYPH} aria-hidden="true" data-line-glyph="">
      {#if sentence.sure}
        <SubjectGlyph subject={sentence.stack.subject} />
      {:else}
        <CircleHelp class="size-3.5 text-muted-foreground" />
      {/if}
    </span>
    <div class="flex min-w-0 flex-col">
      <p class="text-pretty text-sm leading-6 text-foreground/80" data-line-text="">
        {#if sentence.sure}
          <MachineText wrap class="inline text-foreground/80">{sentence.text}</MachineText>
        {:else}
          {sentence.text}
        {/if}
      </p>

      {#if !sentence.sure}
        <p class="mt-0.5 text-[13px] leading-5 text-muted-foreground">
          {m.notifications_lab_brief_unsure()}
        </p>
      {/if}

      <div
        class="flex h-6 min-w-0 items-center gap-1.5 text-xs text-muted-foreground"
        data-line-meta=""
      >
        <Collapsible.Trigger
          class="group/sources -ms-1 flex h-6 shrink-0 items-center gap-1.5 rounded-md px-1 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {#if people.length > 0}
            <span class="flex shrink-0 items-center" data-meta-item="">
              <FaceStack faces={people} key={(person) => person.id}>
                {#snippet face(person)}
                  <LabFace {person} class="size-full" />
                {/snippet}
              </FaceStack>
            </span>
          {/if}
          <span class="tabular-nums" data-meta-item="">
            {m.notifications_lab_count_messages({ count: sentence.messages })}
          </span>
          <span class="flex shrink-0 items-center" data-meta-item="">
            <ChevronDown
              class="size-3 transition-transform duration-200 group-data-[state=open]/sources:rotate-180 motion-reduce:transition-none"
              aria-hidden="true"
            />
          </span>
        </Collapsible.Trigger>
        {#if sentence.circle}
          <span class="shrink-0" aria-hidden="true" data-meta-item="">·</span>
          <span class="flex min-w-0 items-center gap-1">
            <span class="shrink-0" aria-hidden="true" data-meta-item="">
              {sentence.circle.emoji}
            </span>
            <span class="min-w-0 truncate" data-meta-item="">{sentence.circle.name}</span>
          </span>
        {/if}
      </div>

      <Collapsible.Content
        class={cn(
          "overflow-hidden",
          toggled &&
            "data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down motion-reduce:animate-none",
        )}
      >
        <ol class="mt-1 rounded-lg border border-border/60 bg-muted/20 px-2.5 py-1">
          {#each sentence.stack.events as event (event.id)}
            <StackEventRow {event} />
          {/each}
        </ol>
      </Collapsible.Content>
    </div>
  </article>
</Collapsible.Root>
