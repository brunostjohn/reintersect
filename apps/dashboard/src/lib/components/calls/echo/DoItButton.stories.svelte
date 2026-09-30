<script module lang="ts">
  import type { StoryDoItAnswer } from "$lib/components/calls/stories/liveFixtures";
  import type { CallDoIt } from "$lib/components/calls/types";
  import type { EchoActionVariant } from "./types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { userEvent, within } from "storybook/test";
  import CallStoryFrame from "$lib/components/calls/stories/CallStoryFrame.svelte";
  import { STORY_DO_ITS, storyDoIt } from "$lib/components/calls/stories/liveFixtures";
  import DoItButton from "./DoItButton.svelte";
  import { ECHO_FIXTURES } from "./echoFixtures";

  interface ButtonStory {
    readonly answer?: StoryDoItAnswer;
    readonly doIt?: CallDoIt | null;
    readonly blocked?: boolean;
    readonly variant?: EchoActionVariant;
  }

  const { Story } = defineMeta({
    title: "Dashboard/Calls/Do it button",
    component: DoItButton,
  });

  const tap = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Do it" }));
  };
</script>

{#snippet button({
  answer = "started",
  doIt = null,
  blocked = false,
  variant = "pill",
}: ButtonStory)}
  <CallStoryFrame class="flex w-[280px] p-6">
    <DoItButton
      echo={ECHO_FIXTURES.request}
      {doIt}
      ondoit={storyDoIt(answer)}
      {blocked}
      {variant}
    />
  </CallStoryFrame>
{/snippet}

<Story asChild name="Idle">{@render button({})}</Story>

<Story asChild name="Pending" play={tap}>{@render button({ answer: "hang" })}</Story>

<Story asChild name="Taken" play={tap}>{@render button({ answer: "taken" })}</Story>

<Story asChild name="Couldn't start" play={tap}>{@render button({ answer: "failed" })}</Story>

<Story asChild name="No model">{@render button({ blocked: true })}</Story>

<Story asChild name="Running">{@render button({ doIt: STORY_DO_ITS.running })}</Story>

<Story asChild name="Done">{@render button({ doIt: STORY_DO_ITS.done })}</Story>

<Story asChild name="Failed">{@render button({ doIt: STORY_DO_ITS.failed })}</Story>

<Story asChild name="Inline idle">{@render button({ variant: "inline" })}</Story>

<Story asChild name="Inline pending" play={tap}>
  {@render button({ answer: "hang", variant: "inline" })}
</Story>

<Story asChild name="Inline taken" play={tap}>
  {@render button({ answer: "taken", variant: "inline" })}
</Story>

<Story asChild name="Inline couldn't start" play={tap}>
  {@render button({ answer: "failed", variant: "inline" })}
</Story>

<Story asChild name="Inline no model">
  {@render button({ blocked: true, variant: "inline" })}
</Story>

<Story asChild name="Inline running">
  {@render button({ doIt: STORY_DO_ITS.running, variant: "inline" })}
</Story>

<Story asChild name="Inline done">
  {@render button({ doIt: STORY_DO_ITS.done, variant: "inline" })}
</Story>

<Story asChild name="Inline failed">
  {@render button({ doIt: STORY_DO_ITS.failed, variant: "inline" })}
</Story>
