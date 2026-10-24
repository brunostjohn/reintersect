<script module lang="ts">
  import { LOOP_PHASES } from "@reintersect/effect/schema";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ConversationLabelLine from "./ConversationLabelLine.svelte";
  import PrimitiveStoryFrame, { type StoryTheme } from "./PrimitiveStoryFrame.svelte";
  import {
    HEXCLAVE_SSO,
    LABELS,
    LONG_STATUS_LABEL,
    LONG_TITLE,
    NOT_ENGAGED,
    PERSON_TITLE,
  } from "./primitiveStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Circle chat/Primitives/Conversation label line",
    component: ConversationLabelLine,
    parameters: { layout: "fullscreen" },
  });

  const EDGES = [LONG_TITLE, LONG_STATUS_LABEL, PERSON_TITLE, HEXCLAVE_SSO];

  const stay = (event: MouseEvent) => event.preventDefault();
</script>

{#snippet everyPhase(width: "column" | "narrow", theme: StoryTheme | undefined)}
  <PrimitiveStoryFrame {theme} {width} class="gap-0">
    {#each LOOP_PHASES as phase (phase)}
      <ConversationLabelLine label={LABELS[phase]} onopen={stay} onjump={() => {}} />
    {/each}
  </PrimitiveStoryFrame>
{/snippet}

{#snippet quiet(width: "column" | "narrow", theme: StoryTheme | undefined)}
  <PrimitiveStoryFrame {theme} {width} class="gap-0">
    {#each LOOP_PHASES as phase (phase)}
      <ConversationLabelLine label={LABELS[phase]} variant="quiet" onopen={stay} />
    {/each}
    <ConversationLabelLine label={LONG_TITLE} variant="quiet" onopen={stay} />
    <ConversationLabelLine label={LABELS.waiting} variant="quiet" focused onopen={stay} />
  </PrimitiveStoryFrame>
{/snippet}

{#snippet edges(width: "column" | "narrow", theme: StoryTheme | undefined)}
  <PrimitiveStoryFrame {theme} {width} class="gap-0">
    {#each EDGES as label (label.conversationId)}
      <ConversationLabelLine {label} onopen={stay} />
    {/each}
    <ConversationLabelLine label={LABELS.waiting} focused onopen={stay} />
  </PrimitiveStoryFrame>
{/snippet}

{#snippet notEngaged(theme: StoryTheme | undefined)}
  <PrimitiveStoryFrame {theme} class="gap-0">
    <ConversationLabelLine label={LABELS.discussing} onopen={stay} onjump={() => {}} />
    <ConversationLabelLine label={NOT_ENGAGED} onopen={stay} />
    <ConversationLabelLine label={LABELS.discussing} variant="quiet" onopen={stay} />
    <ConversationLabelLine label={NOT_ENGAGED} variant="quiet" onopen={stay} />
    <ConversationLabelLine label={NOT_ENGAGED} focused onopen={stay} />
  </PrimitiveStoryFrame>
{/snippet}

<Story asChild name="Every phase">{@render everyPhase("column", undefined)}</Story>

<Story asChild name="Every phase, dark">{@render everyPhase("column", "dark")}</Story>

<Story asChild name="Every phase, light">{@render everyPhase("column", "light")}</Story>

<Story asChild name="Not engaged yet, no status, dark">{@render notEngaged("dark")}</Story>

<Story asChild name="Not engaged yet, no status, light">{@render notEngaged("light")}</Story>

<Story asChild name="Long, renamed and focused, dark">{@render edges("column", "dark")}</Story>

<Story asChild name="Long, renamed and focused, light">{@render edges("column", "light")}</Story>

<Story asChild name="Narrow container, dark">{@render edges("narrow", "dark")}</Story>

<Story asChild name="Narrow container, every phase, dark"
  >{@render everyPhase("narrow", "dark")}</Story
>

<Story asChild name="Quiet, every phase, dark">{@render quiet("column", "dark")}</Story>

<Story asChild name="Quiet, every phase, light">{@render quiet("column", "light")}</Story>

<Story asChild name="Quiet, narrow container, dark">{@render quiet("narrow", "dark")}</Story>
