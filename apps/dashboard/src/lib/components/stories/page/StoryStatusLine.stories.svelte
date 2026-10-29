<script module lang="ts">
  import type { StoryPhaseChangeRow } from "@reintersect/zero";
  import type { StoryScreenReads } from "./storyScreenStoryZero";
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, within } from "storybook/test";
  import { STORY_VIEWER_ID } from "$lib/components/stories/storiesFixtures";
  import StoryScreenPlayground from "./StoryScreenPlayground.svelte";
  import StoryStatusLine from "./StoryStatusLine.svelte";
  import { SCREEN_PHASE_CHANGES, screenPhaseChange, screenStory } from "./storyScreenFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Stories/Story status line",
    parameters: { layout: "fullscreen" },
  });

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  type StatusStory = ReturnType<typeof screenStory>;

  const LIGHT = { darkMode: { current: "light" } };

  const HOUR_MS = 3_600_000;

  const readsChip =
    (label: string) =>
    async ({ canvasElement }: PlayContext) => {
      await expect(await within(canvasElement).findByText(label)).toBeVisible();
    };

  const outsideNames = (canvasElement: HTMLElement) =>
    Array.from(canvasElement.querySelectorAll("[data-story-waiting-person]"), (node) =>
      node.querySelector("[data-story-waiting-name]")?.textContent?.trim(),
    );

  const showsOutside =
    (names: ReadonlyArray<string>) =>
    async ({ canvasElement }: PlayContext) => {
      await within(canvasElement).findByRole("list", { name: m.stories_page_waiting_people() });
      await expect(outsideNames(canvasElement)).toStrictEqual(names);
    };

  const showsNoOutside = async ({ canvasElement }: PlayContext) => {
    await expect(canvasElement.querySelector("[data-story-waiting-people]")).toBeNull();
  };

  const OUTSIDE = {
    waitingOnPersonIds: ["person-dana", "person-sam"],
    waitingOnProbablePersonIds: ["person-sam"],
  };
</script>

{#snippet line(story: StatusStory, change?: StoryPhaseChangeRow, reads: StoryScreenReads = "ready")}
  <StoryScreenPlayground {reads}>
    <div class="p-8">
      <StoryStatusLine {story} {change} />
    </div>
  </StoryScreenPlayground>
{/snippet}

<Story asChild name="Waiting on someone" play={readsChip("Waiting on Grace")}>
  {@render line(screenStory(), SCREEN_PHASE_CHANGES[0])}
</Story>

<Story asChild name="Waiting on you" play={readsChip(m.circle_chat_status_waiting_on_you())}>
  {@render line(screenStory({ waitingOnMemberIds: [STORY_VIEWER_ID] }), SCREEN_PHASE_CHANGES[0])}
</Story>

<Story
  asChild
  name="Waiting on someone and outside people"
  play={async (context) => {
    await readsChip("Waiting on Grace")(context);
    await showsOutside(["Dana Whitfield", m.people_probably_name({ name: "Sam Lee" })])(context);
  }}
>
  {@render line(screenStory(OUTSIDE), SCREEN_PHASE_CHANGES[0])}
</Story>

<Story
  asChild
  name="Waiting only on outside people"
  play={async (context) => {
    await readsChip(m.circle_chat_status_phase({ phase: "waiting" }))(context);
    await showsOutside(["Dana Whitfield", m.people_probably_name({ name: "Sam Lee" })])(context);
  }}
>
  {@render line(
    screenStory({
      ...OUTSIDE,
      waitingOnMemberIds: [],
      whereStands:
        "Dana is getting procurement to sign off on the annual plan. The revised seat count is still out.",
    }),
    SCREEN_PHASE_CHANGES[0],
  )}
</Story>

<Story
  asChild
  name="Probably waiting on an outside person"
  play={showsOutside([m.people_probably_name({ name: "Priya Raman" })])}
>
  {@render line(
    screenStory({
      waitingOnMemberIds: [],
      waitingOnPersonIds: ["person-priya"],
      waitingOnProbablePersonIds: ["person-priya"],
      whereStands: "The redlined contract went back on Friday. Their counsel hasn't replied.",
    }),
    SCREEN_PHASE_CHANGES[0],
  )}
</Story>

<Story asChild name="Outside people still loading" play={showsNoOutside}>
  {@render line(screenStory(OUTSIDE), SCREEN_PHASE_CHANGES[0], "loading")}
</Story>

<Story asChild name="Outside people not readable" play={showsNoOutside}>
  {@render line(screenStory(OUTSIDE), SCREEN_PHASE_CHANGES[0], "error")}
</Story>

<Story asChild name="Outside people no longer waited on" play={showsNoOutside}>
  {@render line(screenStory({ ...OUTSIDE, phase: "doing", waitingOnMemberIds: [] }))}
</Story>

<Story asChild name="Set by a person">
  {@render line(
    screenStory({
      phase: "doing",
      phaseSource: "person",
      waitingOnMemberIds: [],
      whereStands: "Kai is cutting the TestFlight build. Android work starts after the beta.",
    }),
    screenPhaseChange({ phase: "doing", ago: 3 * HOUR_MS, memberId: "member-kai" }),
  )}
</Story>

<Story asChild name="Done">
  {@render line(
    screenStory({
      phase: "done",
      waitingOnMemberIds: [],
      whereStands: "The beta shipped to 40 teams. Feedback is coming in through the support channel.",
    }),
  )}
</Story>

<Story asChild name="No where it stands">
  {@render line(screenStory({ phase: "discussing", waitingOnMemberIds: [], whereStands: null }))}
</Story>

<Story
  asChild
  name="Person still loading"
  play={readsChip(m.circle_chat_status_phase({ phase: "waiting" }))}
>
  {@render line(screenStory(), SCREEN_PHASE_CHANGES[0], "loading")}
</Story>

<Story
  asChild
  name="Person not readable"
  play={readsChip(m.circle_chat_status_phase({ phase: "waiting" }))}
>
  {@render line(screenStory(), SCREEN_PHASE_CHANGES[0], "error")}
</Story>

<Story asChild name="Light" parameters={LIGHT} play={readsChip("Waiting on Grace")}>
  {@render line(screenStory(), SCREEN_PHASE_CHANGES[0])}
</Story>
