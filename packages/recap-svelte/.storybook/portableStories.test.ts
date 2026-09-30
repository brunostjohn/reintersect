import { composeStories, type composeStory } from "@storybook/sveltekit";
import { cleanup, render } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import * as guestRecapView from "#GuestRecapView.stories.svelte";
import * as recapRows from "#RecapRows.stories.svelte";
import * as recapSummary from "#RecapSummary.stories.svelte";

const modules = { guestRecapView, recapRows, recapSummary } as unknown as Record<
  string,
  Parameters<typeof composeStories>[0]
>;

const composed = Object.fromEntries(
  Object.entries(modules).map(([name, stories]) => [name, composeStories(stories)]),
) as Record<string, Record<string, ReturnType<typeof composeStory>>>;
const cases = Object.entries(composed).flatMap(([group, stories]) =>
  Object.entries(stories).map(([name, story]) => ({ name: `${group}/${name}`, story })),
);

beforeAll(() => {
  Element.prototype.scrollTo = () => undefined;
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

afterEach(() => {
  cleanup();
});

describe("portable recap stories", () => {
  it("extracts at least one story from every module", () => {
    for (const stories of Object.values(composed)) {
      expect(Object.keys(stories).length).toBeGreaterThan(0);
    }
  });

  it.each(cases)("renders $name", async ({ story }) => {
    render(story.Component, { props: story.props });
    await tick();
  });
});
