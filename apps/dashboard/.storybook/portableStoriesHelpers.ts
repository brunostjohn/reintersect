import { composeStories, type composeStory } from "@storybook/sveltekit";
import { render } from "@testing-library/svelte";
import { tick } from "svelte";

type StoryModule = Parameters<typeof composeStories>[0];

export type ComposedStory = ReturnType<typeof composeStory>;

export const composeModules = (modules: Record<string, unknown>) =>
  Object.fromEntries(
    Object.entries(modules as Record<string, StoryModule>).map(([name, stories]) => [
      name,
      composeStories(stories),
    ]),
  ) as Record<string, Record<string, ComposedStory>>;

export const renderStory = async (story: ComposedStory) => {
  const view = render(story.Component, { props: story.props });
  await tick();

  return view;
};
