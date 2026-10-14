<script lang="ts">
  import type { BriefSectionKind, BriefSentence as Sentence } from "./labScenarioFixtures";
  import type { LabAmbient, LabStatus } from "./types";
  import ThumbsDown from "@lucide/svelte/icons/thumbs-down";
  import ThumbsUp from "@lucide/svelte/icons/thumbs-up";
  import { m } from "@reintersect/copy/messages";
  import { Button, Skeleton } from "@reintersect/ui";
  import AmbientLine from "./AmbientLine.svelte";
  import BriefSentence from "./BriefSentence.svelte";
  import LabEmpty from "./LabEmpty.svelte";
  import LabError from "./LabError.svelte";
  import LabSection from "./LabSection.svelte";

  interface Props {
    status: LabStatus;
    since: string;
    messages: number;
    sentences: ReadonlyArray<Sentence>;
    ambient: ReadonlyArray<LabAmbient>;
  }

  const { status, since, messages, sentences, ambient }: Props = $props();

  const SECTIONS: ReadonlyArray<{ kind: BriefSectionKind; title: () => string }> = [
    { kind: "needsYou", title: () => m.notifications_lab_section_needs_you() },
    { kind: "decided", title: () => m.circle_chat_status_phase({ phase: "decided" }) },
    { kind: "agreed", title: () => m.circle_chat_status_phase({ phase: "agreed" }) },
    { kind: "moved", title: () => m.notifications_lab_brief_moved() },
  ];

  const groups = $derived(
    SECTIONS.map((section) => ({
      ...section,
      sentences: sentences.filter((sentence) => sentence.section === section.kind),
    })).filter((section) => section.sentences.length > 0),
  );
</script>

<div class="mx-auto flex w-full max-w-2xl flex-col gap-8 px-4 py-6">
  {#if status === "error"}
    <LabError />
  {:else if status === "empty"}
    <LabEmpty />
  {:else}
    <header class="flex flex-wrap items-start gap-x-4 gap-y-3 px-1">
      <div class="min-w-0 flex-1">
        <h1 class="text-[15px] font-semibold leading-6 text-foreground">
          {m.notifications_lab_brief_title()}
        </h1>
        <p class="text-[13px] text-muted-foreground">
          {m.notifications_lab_brief_since({ when: since })}
        </p>
      </div>
      <Button
        variant="outline"
        size="sm"
        class="h-8 rounded-md text-[13px]"
        disabled={status === "loading"}
      >
        {m.notifications_lab_action_caught_up()}
      </Button>
      <p class="w-full text-xs text-muted-foreground">
        {m.notifications_lab_brief_provenance({ count: messages })}
      </p>
    </header>

    {#if status === "loading"}
      <div class="flex flex-col gap-4 px-1">
        {#each [0, 1, 2] as row (row)}
          <div class="flex flex-col gap-2">
            <Skeleton class="h-4 w-full" />
            <Skeleton class="h-4 w-3/4" />
            <Skeleton class="h-3 w-32" />
          </div>
        {/each}
      </div>
    {:else}
      {#each groups as group (group.kind)}
        <LabSection title={group.title()} count={group.sentences.length}>
          <div class="flex flex-col divide-y divide-border/50 px-1">
            {#each group.sentences as sentence (sentence.id)}
              <BriefSentence {sentence} />
            {/each}
          </div>
        </LabSection>
      {/each}

      <div class="flex items-center gap-1 px-1 text-xs text-muted-foreground">
        <span class="me-1">{m.notifications_lab_brief_feedback()}</span>
        <Button
          variant="ghost"
          size="icon"
          class="size-7 rounded-full"
          aria-label={m.notifications_lab_brief_useful()}
        >
          <ThumbsUp class="size-3.5" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          class="size-7 rounded-full"
          aria-label={m.notifications_lab_brief_not_useful()}
        >
          <ThumbsDown class="size-3.5" />
        </Button>
      </div>

      {#if ambient.length > 0}
        <LabSection title={m.notifications_lab_section_everything_else()}>
          <div class="flex flex-col">
            {#each ambient as item (item.circle.id)}
              <AmbientLine ambient={item} />
            {/each}
          </div>
        </LabSection>
      {/if}
    {/if}
  {/if}
</div>
