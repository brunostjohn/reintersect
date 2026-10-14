<script module lang="ts">
  import type { ChatAuthor, ConversationLabel } from "$lib/components/circleChat/types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { userEvent } from "storybook/test";
  import ActorAvatar from "$lib/components/identity/ActorAvatar.svelte";
  import PrimitiveStoryFrame, { type StoryTheme } from "./PrimitiveStoryFrame.svelte";
  import { KAI, LABELS, LONG_TITLE, MIRA, PERSON_TITLE, THEO } from "./primitiveStoryFixtures";
  import SwitchTag from "./SwitchTag.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Circle chat/Primitives/Switch tag",
    component: SwitchTag,
    parameters: { layout: "fullscreen" },
  });

  interface Example {
    readonly author: ChatAuthor;
    readonly label: ConversationLabel;
    readonly text: string;
    readonly pressed?: boolean;
  }

  const EXAMPLES: ReadonlyArray<Example> = [
    {
      author: KAI,
      label: LABELS.waiting,
      text: "looking. pretty sure we never resubscribe the presence channel after a reconnect",
    },
    {
      author: THEO,
      label: LABELS.agreed,
      text: "+1 on killing it. annual only ever comes up on sales calls",
      pressed: true,
    },
    {
      author: MIRA,
      label: LONG_TITLE,
      text: "it happened to me again after the 1.42 update, landed in Hexclave instead of ours",
    },
    {
      author: MIRA,
      label: PERSON_TITLE,
      text: "callback works locally now, pushing in five",
    },
  ];

  const focusFirstTag = async () => {
    await userEvent.tab();
  };
</script>

{#snippet inlineRows(theme: StoryTheme)}
  <PrimitiveStoryFrame {theme} class="gap-4">
    {#each EXAMPLES as example (example.text)}
      <div class="flex gap-3 px-4">
        <ActorAvatar identity={example.author.identity} sizes="32px" class="size-8" />
        <div class="min-w-0 flex-1">
          <div class="flex min-w-0 items-center gap-2">
            <p class="truncate text-sm font-semibold leading-5">{example.author.name}</p>
            <span class="shrink-0 text-xs text-muted-foreground">9:41 AM</span>
            <span aria-hidden="true" class="shrink-0 text-xs text-muted-foreground/60">·</span>
            <SwitchTag label={example.label} pressed={example.pressed} variant="inline" />
          </div>
          <p class="text-sm leading-6">{example.text}</p>
        </div>
      </div>
    {/each}
  </PrimitiveStoryFrame>
{/snippet}

{#snippet rows(width: "column" | "narrow", theme: StoryTheme | undefined)}
  <PrimitiveStoryFrame {theme} {width} class="gap-4">
    {#each EXAMPLES as example (example.text)}
      <div class="flex gap-3 px-4">
        <ActorAvatar identity={example.author.identity} sizes="32px" class="size-8" />
        <div class="min-w-0 flex-1">
          <div class="flex min-w-0 items-center gap-2">
            <p class="truncate text-sm font-semibold leading-5">{example.author.name}</p>
            <span class="shrink-0 text-xs text-muted-foreground">9:41 AM</span>
            <SwitchTag label={example.label} pressed={example.pressed} class="ml-auto" />
          </div>
          <p class="text-sm leading-6">{example.text}</p>
        </div>
      </div>
    {/each}
  </PrimitiveStoryFrame>
{/snippet}

<Story asChild name="In a message header">{@render rows("column", undefined)}</Story>

<Story asChild name="In a message header, dark">{@render rows("column", "dark")}</Story>

<Story asChild name="In a message header, light">{@render rows("column", "light")}</Story>

<Story asChild name="Narrow container, dark">{@render rows("narrow", "dark")}</Story>

<Story asChild name="Inline variant, dark">{@render inlineRows("dark")}</Story>

<Story asChild name="Inline variant, light">{@render inlineRows("light")}</Story>

<Story asChild name="Keyboard focus, dark" play={focusFirstTag}
  >{@render rows("column", "dark")}</Story
>
