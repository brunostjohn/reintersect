<script module lang="ts">
  import type { StoryBriefSection } from "@reintersect/effect/schema";
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { Array } from "effect";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import StoriesPlayground from "$lib/components/stories/StoriesPlayground.svelte";
  import {
    MOBILE_STORY,
    POPULATED_STORIES,
    STORY_BRIEF_GATED_SENTENCES,
    STORY_BRIEF_SENTENCES,
  } from "$lib/components/stories/storiesFixtures";
  import { storyPath } from "$lib/components/stories/storiesPage";
  import StoriesBriefPlayground from "./StoriesBriefPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Stories/Brief",
    parameters: { layout: "fullscreen" },
  });

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  const LIGHT = { darkMode: { current: "light" } };

  const PHONE = { viewport: { value: "mobile2", isRotated: false } };

  const UNREADABLE_SENTENCE = "Hiring for the platform team is lining up behind the launch.";

  const WITH_UNREADABLE_STORY = [
    ...STORY_BRIEF_SENTENCES,
    {
      section: "direction" as const,
      text: UNREADABLE_SENTENCE,
      storyIds: ["story-not-shared"],
      sources: [{ kind: "story" as const, id: "story-not-shared" }],
      gates: [],
      accessGates: [],
    },
  ];

  const UNNAMED_SENTENCE =
    "Annual plans are settling into the launch, now that the team agreed on two months free.";

  const WITH_UNNAMED_STORY = Array.map(STORY_BRIEF_SENTENCES, (sentence) =>
    sentence.section === "converging" ? { ...sentence, text: UNNAMED_SENTENCE } : sentence,
  );

  const heading = (section: StoryBriefSection) => m.stories_brief_section({ section });

  const sectionIn = (canvasElement: HTMLElement, section: StoryBriefSection) => {
    const found = canvasElement.querySelector<HTMLElement>(`[data-brief-section="${section}"]`);

    if (found === null) throw new Error(`No ${section} section yet`);

    return found;
  };

  const openSources = async (section: HTMLElement) => {
    await userEvent.click(
      within(section).getByRole("button", { name: m.stories_brief_sources_hint() }),
    );
  };

  const showsSections = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);

    await expect(
      await canvas.findByRole("region", { name: m.stories_brief_label() }),
    ).toBeVisible();
    await expect(canvas.getByRole("heading", { name: heading("direction") })).toBeVisible();
    await expect(canvas.getByRole("heading", { name: heading("converging") })).toBeVisible();
    await expect(canvas.getByRole("heading", { name: heading("waiting") })).toBeVisible();
  };

  const namesStoriesInPlace = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);
    const chips = await canvas.findAllByRole("link", { name: MOBILE_STORY.title });
    const waiting = within(sectionIn(canvasElement, "waiting"));

    await expect(chips).toHaveLength(2);
    await expect(chips[0]).toHaveAttribute("href", storyPath(MOBILE_STORY.id));
    await expect(
      canvasElement.querySelectorAll("[data-brief-story]:not([data-brief-sentence] *)"),
    ).toHaveLength(0);
    await expect(waiting.getAllByRole("link")).toHaveLength(1);
    await expect(waiting.getByText(/waiting on Grace's review of the onboarding/u)).toBeVisible();
  };

  const keepsUnnamedStoryInSources = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);

    await expect(await canvas.findByText(UNNAMED_SENTENCE)).toBeVisible();

    const converging = sectionIn(canvasElement, "converging");

    await expect(converging.querySelectorAll("[data-brief-story]")).toHaveLength(0);
    await openSources(converging);
    await expect(
      await body.findByText("Pricing v2", { selector: "[data-brief-sources] *" }),
    ).toBeVisible();
    await expect(body.getByText("Offer annual plans at two months free")).toBeVisible();
  };

  const showsNothing = async ({ canvasElement }: PlayContext) => {
    await expect(
      within(canvasElement).queryByRole("region", { name: m.stories_brief_label() }),
    ).toBeNull();
  };
</script>

<Story
  name="Populated"
  play={async (context) => {
    await showsSections(context);
    await expect(
      within(context.canvasElement).getByRole("heading", { name: heading("next") }),
    ).toBeVisible();
    await expect(within(context.canvasElement).getByText(/waiting on Grace's review/u)).toBeVisible();
  }}
>
  <StoriesPlayground rows={POPULATED_STORIES} brief={STORY_BRIEF_SENTENCES}>
    <StoriesBriefPlayground />
  </StoriesPlayground>
</Story>

<Story
  name="Gated sentences and sections"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);

    await expect(await canvas.findByText(/same annual numbers/u)).toBeVisible();

    const waiting = canvasElement.querySelector('[data-brief-section="waiting"]');
    const converging = canvasElement.querySelector('[data-brief-section="converging"]');

    await expect(waiting?.querySelectorAll("[data-brief-lock]")).toHaveLength(2);
    await expect(converging?.querySelectorAll("[data-brief-lock]")).toHaveLength(1);
    await expect(
      sectionIn(canvasElement, "direction").querySelectorAll("[data-brief-lock]"),
    ).toHaveLength(0);
    await expect(
      canvasElement.querySelectorAll("[data-brief-heading] [data-brief-lock]"),
    ).toHaveLength(0);

    const [lock] = await within(converging as HTMLElement).findAllByRole("button", {
      name: m.editor_stories_gate_tooltip_circle({ circle: "Leadership" }),
    });

    if (lock === undefined) return;

    await userEvent.hover(lock);
    await waitFor(() =>
      expect(
        body.getAllByText(m.editor_stories_gate_tooltip_circle({ circle: "Leadership" })).length,
      ).toBeGreaterThan(1),
    );
  }}
>
  <StoriesPlayground rows={POPULATED_STORIES} brief={STORY_BRIEF_GATED_SENTENCES}>
    <StoriesBriefPlayground />
  </StoriesPlayground>
</Story>

<Story name="Story names in the sentence" play={namesStoriesInPlace}>
  <StoriesPlayground rows={POPULATED_STORIES} brief={STORY_BRIEF_SENTENCES}>
    <StoriesBriefPlayground />
  </StoriesPlayground>
</Story>

<Story name="Story names in the sentence, light" parameters={LIGHT} play={namesStoriesInPlace}>
  <StoriesPlayground rows={POPULATED_STORIES} brief={STORY_BRIEF_SENTENCES}>
    <StoriesBriefPlayground />
  </StoriesPlayground>
</Story>

<Story name="A cited story not named in the text" play={keepsUnnamedStoryInSources}>
  <StoriesPlayground rows={POPULATED_STORIES} brief={WITH_UNNAMED_STORY}>
    <StoriesBriefPlayground />
  </StoriesPlayground>
</Story>

<Story
  name="A cited story not named in the text, light"
  parameters={LIGHT}
  play={keepsUnnamedStoryInSources}
>
  <StoriesPlayground rows={POPULATED_STORIES} brief={WITH_UNNAMED_STORY}>
    <StoriesBriefPlayground />
  </StoriesPlayground>
</Story>

<Story
  name="Sources popover"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);

    await expect(await canvas.findByText(/waiting on Grace's review/u)).toBeVisible();
    await openSources(sectionIn(canvasElement, "waiting"));
    await waitFor(() => expect(body.getByText(m.stories_brief_sources_title())).toBeVisible());
    await expect(body.getByText("Onboarding screens review")).toBeVisible();
  }}
>
  <StoriesPlayground rows={POPULATED_STORIES} brief={STORY_BRIEF_SENTENCES}>
    <StoriesBriefPlayground />
  </StoriesPlayground>
</Story>

<Story
  name="Clicking a sentence opens its sources"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);

    await userEvent.click(await canvas.findByText(/waiting on Grace's review/u));
    await waitFor(() => expect(body.getByText(m.stories_brief_sources_title())).toBeVisible());
    await expect(body.getByText("Onboarding screens review")).toBeVisible();
  }}
>
  <StoriesPlayground rows={POPULATED_STORIES} brief={STORY_BRIEF_SENTENCES}>
    <StoriesBriefPlayground />
  </StoriesPlayground>
</Story>

<Story
  name="Sentence about a story you can't open"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByText(/waiting on Grace's review/u)).toBeVisible();
    await expect(canvas.queryByText(UNREADABLE_SENTENCE)).toBeNull();
  }}
>
  <StoriesPlayground rows={POPULATED_STORIES} brief={WITH_UNREADABLE_STORY}>
    <StoriesBriefPlayground />
  </StoriesPlayground>
</Story>

<Story
  name="Phone"
  globals={PHONE}
  play={async (context) => {
    await showsSections(context);

    const brief = context.canvasElement.querySelector<HTMLElement>("[data-stories-brief]");

    await expect(brief?.querySelectorAll("[data-brief-story]").length).toBeGreaterThan(0);
    await expect(brief?.scrollWidth).toBeLessThanOrEqual(brief?.clientWidth ?? 0);
  }}
>
  <StoriesPlayground rows={POPULATED_STORIES} brief={STORY_BRIEF_GATED_SENTENCES}>
    <StoriesBriefPlayground />
  </StoriesPlayground>
</Story>

<Story name="Light" parameters={LIGHT} play={showsSections}>
  <StoriesPlayground rows={POPULATED_STORIES} brief={STORY_BRIEF_GATED_SENTENCES}>
    <StoriesBriefPlayground />
  </StoriesPlayground>
</Story>

<Story name="Loading renders nothing" play={showsNothing}>
  <StoriesPlayground rows={POPULATED_STORIES} brief="loading">
    <StoriesBriefPlayground />
  </StoriesPlayground>
</Story>

<Story name="Nothing to say renders nothing" play={showsNothing}>
  <StoriesPlayground rows={POPULATED_STORIES} brief={[]}>
    <StoriesBriefPlayground />
  </StoriesPlayground>
</Story>

<Story name="No brief yet renders nothing" play={showsNothing}>
  <StoriesPlayground rows={POPULATED_STORIES} brief="none">
    <StoriesBriefPlayground />
  </StoriesPlayground>
</Story>

<Story name="Brief failed to load" play={showsNothing}>
  <StoriesPlayground rows={POPULATED_STORIES} brief="error">
    <StoriesBriefPlayground />
  </StoriesPlayground>
</Story>
