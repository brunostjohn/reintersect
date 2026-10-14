<script lang="ts">
  import type { BriefSectionKind, BriefSentence as Sentence } from "./labScenarioFixtures";
  import ThumbsDown from "@lucide/svelte/icons/thumbs-down";
  import ThumbsUp from "@lucide/svelte/icons/thumbs-up";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import BriefSentence from "./BriefSentence.svelte";

  interface Props {
    since: string;
    messages: number;
    sentences: ReadonlyArray<Sentence>;
    nouns: string;
    oncaughtup: () => void;
  }

  const { since, messages, sentences, nouns, oncaughtup }: Props = $props();

  const runs = $derived(sentences.filter((sentence) => sentence.section === "agents").length);
  const SECTIONS: ReadonlyArray<{ kind: BriefSectionKind; title: () => string }> = [
    { kind: "agents", title: () => m.notifications_lab_brief_agents({ nouns, count: runs }) },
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

<section
  class="@container/brief flex flex-col gap-4 rounded-xl border border-border/70 px-4 py-3.5"
  aria-label={m.notifications_lab_brief_title()}
>
  <header class="flex flex-wrap items-start gap-x-4 gap-y-2">
    <div class="min-w-0 flex-1">
      <h2 class="text-[15px] font-semibold leading-6 text-foreground">
        {m.notifications_lab_brief_title()}
      </h2>
      <p class="text-[13px] text-muted-foreground">
        {m.notifications_lab_brief_since({ when: since })}
      </p>
    </div>
    <Button variant="outline" size="sm" class="h-8 rounded-md text-[13px]" onclick={oncaughtup}>
      {m.notifications_lab_action_caught_up()}
    </Button>
    <p class="w-full text-pretty text-xs text-muted-foreground">
      {m.notifications_lab_brief_provenance({ count: messages })}
    </p>
  </header>

  {#each groups as group (group.kind)}
    <div class="flex flex-col">
      <h3 class="text-[13px] font-medium text-foreground">{group.title()}</h3>
      <div class="flex flex-col divide-y divide-border/50">
        {#each group.sentences as sentence (sentence.id)}
          <BriefSentence {sentence} />
        {/each}
      </div>
    </div>
  {/each}

  <div class="flex items-center gap-1 text-xs text-muted-foreground">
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
</section>
